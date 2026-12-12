/**
 * Register the plain text preview. Bind a controller from /source-preview-controller.
 * @module source-preview
 */
import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repositoryStyles } from "./styles.js";
import { emit, type FileIdentity } from "./contracts.js";
export type { FileIdentity } from "./contracts.js";
import type { SourcePreviewController, SourcePreviewState } from "./source-preview-controller.js";

/** Controls in the source preview, in display order. */
export type SourcePreviewAction = "close" | "refresh" | "copy";

/** Plaintext source reader. Annotation selection belongs to SourceAnnotationPanel, not this view. */
@customElement("cw-source-preview")
export class CwSourcePreview extends LitElement {
  @property({ attribute: false }) controller?: SourcePreviewController;
  /** Omit for all controls. Supply a subset or [] for a host-owned toolbar. */
  @property({ attribute: false }) actions?: readonly SourcePreviewAction[];
  /** Visible label for the close intent. Blank labels fall back to Back. */
  @property({ attribute: "close-label" }) closeLabel = "Back";

  @state() private copyStatus = "";
  private subscribed?: SourcePreviewController;
  private previous?: SourcePreviewState | null;
  private copySequence = 0;
  private readonly onChange = (): void => {
    this.requestUpdate();
  };

  override connectedCallback(): void {
    super.connectedCallback();
    this.subscribe();
    this.requestUpdate();
  }

  override disconnectedCallback(): void {
    this.subscribed?.removeEventListener("change", this.onChange);
    this.subscribed = undefined;
    ++this.copySequence;
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (changed.has("controller")) this.subscribe();
    const next = this.controller?.state;
    if (
      !this.allows("copy") ||
      next?.file !== this.previous?.file ||
      next?.status !== this.previous?.status
    ) {
      this.copyStatus = "";
      ++this.copySequence;
    }
  }

  protected override updated(): void {
    const next = this.controller?.state;
    if (next?.file !== this.previous?.file || next?.status !== this.previous?.status) {
      const pane = this.renderRoot.querySelector<HTMLElement>(".scroll");
      if (pane) pane.scrollTop = next?.scrollTop ?? 0;
    }
    this.previous = next;
  }

  private subscribe(): void {
    if (!this.isConnected || this.subscribed === this.controller) return;
    this.subscribed?.removeEventListener("change", this.onChange);
    this.subscribed = this.controller;
    this.subscribed?.addEventListener("change", this.onChange);
  }

  private current(expected: SourcePreviewState, controller = this.controller): boolean {
    const state = controller?.state;
    return (
      this.isConnected &&
      controller === this.controller &&
      state?.file === expected.file &&
      state.status === expected.status
    );
  }

  private allows(action: SourcePreviewAction): boolean {
    return this.actions === undefined || this.actions.includes(action);
  }

  private async copy(expected: SourcePreviewState): Promise<void> {
    if (!expected.preview || expected.preview.binary) return;
    const sequence = ++this.copySequence,
      controller = this.controller;
    let message: string;
    try {
      await navigator.clipboard.writeText(expected.preview.content);
      message = expected.preview.truncated ? "Copied displayed preview" : "Copied file contents";
    } catch {
      message = "Copy unavailable";
    }
    if (sequence === this.copySequence && this.allows("copy") && this.current(expected, controller))
      this.copyStatus = message;
  }

  private renderActions(state: SourcePreviewState) {
    if (this.actions?.length === 0) return nothing;
    const active = (event: Event, action: SourcePreviewAction) =>
      this.renderRoot.contains(event.currentTarget as Node) &&
      this.allows(action) &&
      this.current(state);
    return html`<div class="actions" part="actions" role="group" aria-label="Preview actions">
      ${this.allows("close")
        ? html`<button
            type="button"
            part="close"
            @click=${(event: Event) => {
              if (active(event, "close")) emit(this, "cw:source-preview-close", state.file);
            }}
          >
            ${this.closeLabel?.trim() || "Back"}
          </button>`
        : nothing}
      ${this.allows("refresh")
        ? html`<button
            type="button"
            part="refresh"
            ?disabled=${state.status === "loading"}
            @click=${(event: Event) => {
              if (active(event, "refresh")) void this.controller?.refresh();
            }}
          >
            Refresh
          </button>`
        : nothing}
      ${this.allows("copy")
        ? html`<button
            type="button"
            part="copy"
            aria-label=${state.preview?.truncated ? "Copy displayed preview" : "Copy file contents"}
            ?disabled=${state.status !== "ready" || state.preview?.binary || !state.preview}
            @click=${(event: Event) => {
              if (active(event, "copy")) void this.copy(state);
            }}
          >
            Copy
          </button>`
        : nothing}
    </div>`;
  }

  override render() {
    const state = this.controller?.state;
    if (!state) return html`<p part="empty">Open a file to preview its source.</p>`;
    const preview = state.preview;
    return html`<section part="preview" aria-label="Source preview">
      <header part="header">
        <div part="identity">
          <strong>${state.file.path}</strong>
          <small>${state.file.repositoryId} · <bdi>${state.file.ref}</bdi></small>
          ${preview
            ? html`<small part="facts">
                ${preview.size === undefined ? "Size unavailable" : `${preview.size} bytes`} ·
                Read-only snapshot
              </small>`
            : nothing}
        </div>
        ${this.renderActions(state)}
      </header>
      <div
        class="scroll"
        part="scroll"
        @scroll=${(event: Event) => {
          if (this.current(state))
            this.controller?.rememberScroll((event.currentTarget as HTMLElement).scrollTop);
        }}
      >
        ${state.status === "loading" ? html`<p role="status">Loading source…</p>` : nothing}
        ${state.status === "error"
          ? html`<p role="alert" part="error">${state.error}</p>`
          : nothing}
        ${preview
          ? preview.binary
            ? html`<p>Binary file. No text preview available.</p>`
            : html`${preview.truncated
                  ? html`<p role="status">
                      ${this.allows("copy")
                        ? "Preview truncated. Copy includes only the displayed text."
                        : "Preview truncated."}
                    </p>`
                  : nothing}
                ${!preview.content ? html`<p>Empty text preview.</p>` : nothing}
                <pre
                  tabindex="0"
                  role="document"
                  aria-label="File contents"
                  part="source"
                ><code>${preview.content}</code></pre>`
          : nothing}
      </div>
      <p role="status" part="copy-status">${this.copyStatus}</p>
    </section>`;
  }

  static override styles = css`
    ${repositoryStyles}
    :host {
      display: block;
      min-width: 0;
    }
    section {
      min-width: 0;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      align-items: center;
      padding: 0.5rem 0.75rem;
      border-bottom: 1px solid var(--_cw-border);
    }
    header > div:not(.actions) {
      flex: 1 1 12rem;
      min-width: 0;
      overflow-wrap: anywhere;
    }
    .actions {
      min-width: 0;
      overflow-wrap: anywhere;
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
    }
    .actions button {
      max-width: 100%;
      overflow-wrap: anywhere;
    }
    small {
      display: block;
      color: var(--_cw-muted);
      font-size: 0.875em;
      line-height: 1.4;
    }
    bdi {
      word-break: break-all;
    }
    @media (pointer: coarse) {
      button {
        min-block-size: 2.75rem;
        min-inline-size: 2.75rem;
      }
    }
    .scroll {
      box-sizing: border-box;
      max-height: var(--cw-source-preview-height, 30rem);
      overflow: auto;
      padding: 0.75rem;
    }
    pre {
      margin: 0;
      white-space: pre;
      overflow: auto;
      font-size: 0.875em;
      line-height: 1.5;
    }
    p {
      margin: 0.5rem 0;
      overflow-wrap: anywhere;
    }
    [part="copy-status"] {
      padding-inline: 0.75rem;
    }
    [part="copy-status"]:empty {
      margin: 0;
    }
  `;
}

declare global {
  interface HTMLElementEventMap {
    "cw:source-preview-close": CustomEvent<FileIdentity>;
  }
  interface HTMLElementTagNameMap {
    "cw-source-preview": CwSourcePreview;
  }
}
