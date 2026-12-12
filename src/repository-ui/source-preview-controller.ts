/**
 * Manage bounded file previews without registering a view.
 * @module source-preview-controller
 */
import {
  copyScope,
  messageOf,
  validScope,
  type FileIdentity,
  type SourcePreview,
  type SourcePreviewClient,
} from "./contracts.js";
export type {
  FileIdentity,
  RepositoryScope,
  SourcePreview,
  SourcePreviewClient,
} from "./contracts.js";

export const SOURCE_PREVIEW_MAX_BYTES = 256 * 1024;
export const SOURCE_PREVIEW_MAX_CHARS = 256 * 1024;
export const SOURCE_PREVIEW_MAX_SURFACES = 20;

export interface SourcePreviewState {
  readonly surfaceId: string;
  readonly file: FileIdentity;
  readonly status: "loading" | "ready" | "error";
  readonly preview: SourcePreview | null;
  readonly error: string;
  readonly scrollTop: number;
}

/** Owns bounded preview snapshots for up to 20 surfaces, not editor buffers.
 * Selection never implicitly re-reads a file. Dispose when the host closes. */
export class SourcePreviewController extends EventTarget {
  private readonly files = new Map<string, SourcePreviewState>();
  private readonly requests = new Map<string, AbortController>();
  private selected = "";
  private disposed = false;

  constructor(private client: SourcePreviewClient) {
    super();
  }

  get surfaceId(): string {
    return this.selected;
  }
  get state(): SourcePreviewState | null {
    return this.files.get(this.selected) ?? null;
  }

  selectSurface(surfaceId: string): void {
    if (this.disposed) return;
    this.selected = surfaceId;
    this.changed();
  }

  /** Changing transport invalidates every cached snapshot and pending request. */
  setClient(client: SourcePreviewClient): void {
    if (client === this.client || this.disposed) return;
    this.client = client;
    this.clear();
    if (!this.disposed && client === this.client) this.changed();
  }

  /**
   * Select a surface and load its preview, superseding an older request for the same surface.
   * Inspect `state.status` for errors, including a response with the wrong ref or path.
   * @param surfaceId - Stable view key, independent of the file path.
   * @param identity - Repository, resolved revision and exact path.
   * @param scrollTop - Initial vertical offset in pixels.
   */
  async open(surfaceId: string, identity: FileIdentity, scrollTop = 0): Promise<void> {
    if (this.disposed || !surfaceId || !validScope(identity) || !identity.path) return;
    // A replacement or a cache eviction displaces at most one surface.
    const displaced =
      !this.files.has(surfaceId) && this.files.size >= SOURCE_PREVIEW_MAX_SURFACES
        ? this.files.keys().next().value!
        : surfaceId;
    const previous = this.requests.get(displaced);
    this.files.delete(displaced);
    this.requests.delete(displaced);
    const file = Object.freeze({ ...copyScope(identity), path: identity.path });
    const state: SourcePreviewState = Object.freeze({
      surfaceId,
      file,
      status: "loading",
      preview: null,
      error: "",
      scrollTop: Number.isFinite(scrollTop) && scrollTop >= 0 ? scrollTop : 0,
    });
    const abort = new AbortController(),
      client = this.client;
    this.requests.set(surfaceId, abort);
    this.files.set(surfaceId, state);
    this.selected = surfaceId;
    // Both abort and change listeners can synchronously close, rebind or
    // supersede this request. Publish ownership first, then recheck it.
    previous?.abort();
    if (!this.current(state, client)) return;
    this.changed();
    if (!this.current(state, client)) return;
    try {
      const result = await client.preview(file, {
        maxBytes: SOURCE_PREVIEW_MAX_BYTES,
        signal: abort.signal,
      });
      if (!this.current(state, client)) return;
      if (result.ref !== file.ref || result.path !== file.path)
        throw new Error("Preview returned a different source identity.");
      const preview: SourcePreview = Object.freeze({
        ...result,
        content: result.binary ? "" : result.content.slice(0, SOURCE_PREVIEW_MAX_CHARS),
        truncated:
          result.truncated || (!result.binary && result.content.length > SOURCE_PREVIEW_MAX_CHARS),
      });
      this.files.set(surfaceId, Object.freeze({ ...state, status: "ready", preview }));
    } catch (error) {
      if (!this.current(state, client)) return;
      this.files.set(
        surfaceId,
        Object.freeze({ ...state, status: "error", error: messageOf(error) }),
      );
    } finally {
      if (this.requests.get(surfaceId) === abort) this.requests.delete(surfaceId);
    }
    if (!this.disposed && this.selected === surfaceId) this.changed();
  }

  /** Reload only if the expected snapshot is still selected, preserving its scroll offset. */
  refresh(expected: SourcePreviewState | null = this.state): Promise<void> {
    return expected && expected === this.state
      ? this.open(expected.surfaceId, expected.file, expected.scrollTop)
      : Promise.resolve();
  }

  /** Remove a surface once. Closing it again is silent, including from a change listener. */
  close(surfaceId = this.selected): void {
    if (!this.files.has(surfaceId)) return;
    const request = this.requests.get(surfaceId);
    this.requests.delete(surfaceId);
    this.files.delete(surfaceId);
    request?.abort();
    if (!this.disposed && surfaceId === this.selected && !this.files.has(surfaceId)) this.changed();
  }

  rememberScroll(top: number): void {
    const state = this.state;
    if (state?.status === "ready" && Number.isFinite(top) && top >= 0 && state.scrollTop !== top) {
      this.files.set(this.selected, Object.freeze({ ...state, scrollTop: top }));
      // No change notification: scrolling must not trigger a render/scroll restore loop.
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.clear();
    this.changed();
  }

  private clear(): void {
    const pending = [...this.requests.values()];
    this.requests.clear();
    this.files.clear();
    for (const request of pending) request.abort();
  }

  private current(state: SourcePreviewState, client: SourcePreviewClient): boolean {
    return !this.disposed && this.client === client && this.files.get(state.surfaceId) === state;
  }

  private changed(): void {
    this.dispatchEvent(new Event("change"));
  }
}
