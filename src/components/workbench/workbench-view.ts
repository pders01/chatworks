/**
 * Mount a supplied renderer or a registered view in `cw-workbench-view`.
 *
 * @module workbench-view
 */
import { LitElement, css, html, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import type { WorkbenchRegistry, WorkbenchView } from "../../lib/workbench.js";
import { asDisposable, type Disposable, type DisposableLike } from "../../lib/disposable.js";
import { RegistryBinding } from "./registry-binding.js";
import { browserStyles } from "../../styles.js";

/** A caller-owned renderer. Use the signal to stop pending work. Return a cleanup
 * function or disposable for resources that outlive the mount call. */
export interface ViewRenderer {
  id: string;
  mount(surface: HTMLElement, signal: AbortSignal): DisposableLike | Promise<DisposableLike>;
}

interface Mount {
  id: string;
  registry?: WorkbenchRegistry;
  view: ViewRenderer | WorkbenchView;
  abort: AbortController;
  disposable?: Disposable;
}

/** Owns one mount surface at a time. Replacing the binding or disconnecting retires
 * it, including when async setup is still in flight. */
@customElement("cw-workbench-view")
export class CwWorkbenchView extends LitElement {
  /** A direct renderer takes precedence over the registry. Null displays the empty
   * state; undefined uses registry and viewId. Keep the same object to retain the surface. */
  @property({ attribute: false }) view?: ViewRenderer | null;
  @property({ attribute: false }) registry?: WorkbenchRegistry;
  @property({ type: String, attribute: "view-id" }) viewId = "";
  @property({ type: String }) empty = "Select a view";

  @state() private phase: "empty" | "mounting" | "ready" | "error" = "empty";
  @state() private error = "";

  private active?: Mount;
  private scheduled = false;

  constructor() {
    super();
    new RegistryBinding(this, () => (this.view === undefined ? this.registry : undefined));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this.unmount();
  }

  protected override updated(): void {
    // Defer external code until after the update. A cleanup can itself navigate.
    if (this.scheduled) return;
    this.scheduled = true;
    queueMicrotask(() => {
      this.scheduled = false;
      if (this.isConnected) void this.mountView();
    });
  }

  private current(mount: Mount): boolean {
    if (!this.isConnected || this.active !== mount) return false;
    if (mount.registry)
      return (
        this.view === undefined &&
        this.registry === mount.registry &&
        this.viewId === mount.id &&
        mount.registry.view(mount.id) === mount.view
      );
    return this.view === mount.view;
  }

  private accept(mount: Mount): boolean {
    if (this.current(mount)) return true;
    // A result can settle after a property change but before Lit processes it.
    // Do not mistake this retired mount for a live one if the caller switches back.
    if (this.active === mount) this.unmount();
    return false;
  }

  private async mountView(): Promise<void> {
    if (this.active && this.current(this.active)) return;
    this.unmount();
    if (!this.isConnected) return;

    const direct = this.view;
    const registry = direct === undefined ? this.registry : undefined;
    const id = direct?.id ?? this.viewId;
    if (!direct && (!registry || !id)) {
      this.phase = "empty";
      return;
    }
    const registered = registry?.view(id);
    const view = direct ?? registered;
    if (!view) {
      this.error = `View is not available: ${id}`;
      this.phase = "error";
      return;
    }
    const mount: Mount = { id, view, registry, abort: new AbortController() };
    this.active = mount;
    this.phase = "mounting";
    this.error = "";
    const surface = this.ownerDocument.createElement("div");
    surface.className = "surface";
    surface.setAttribute("part", "surface");
    this.renderRoot.querySelector(".mount")!.replaceChildren(surface);
    try {
      const result = await (direct
        ? direct.mount(surface, mount.abort.signal)
        : registered!.mount(surface, registry!.viewContext(id)));
      const disposable = asDisposable(result);
      if (!this.accept(mount)) {
        this.release(disposable);
        return;
      }
      mount.disposable = disposable;
      this.phase = "ready";
    } catch (error) {
      if (!this.accept(mount)) return;
      // Retain the failed binding so unrelated renders cannot restart it.
      surface.remove();
      mount.abort.abort();
      if (!this.accept(mount)) return;
      this.phase = "error";
      this.error = error instanceof Error ? error.message : String(error);
      this.dispatchEvent(
        new CustomEvent("cw:view-error", {
          detail: { viewId: id, error },
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private release(disposable?: Disposable): void {
    try {
      disposable?.dispose();
    } catch {
      // Best-effort cleanup, as in DisposableStore. Never strand the next view.
    }
  }

  private unmount(): void {
    const mount = this.active;
    if (!mount) return;
    this.active = undefined;
    mount.abort.abort();
    this.release(mount.disposable);
    this.renderRoot.querySelector(".mount")?.replaceChildren();
  }

  override render() {
    return html`
      <div class="mount" part="mount"></div>
      ${this.phase === "empty"
        ? html`<div class="state empty" part="empty">${this.empty}</div>`
        : this.phase === "mounting"
          ? html`<div class="state loading" part="loading" role="status">Loading view…</div>`
          : this.phase === "error"
            ? html`<div class="state error" part="error" role="alert">${this.error}</div>`
            : nothing}
    `;
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: grid;
      grid-template: minmax(0, 1fr) / minmax(0, 1fr);
      min-width: 0;
      min-height: 0;
    }
    .mount,
    .state {
      grid-area: 1/1;
    }
    .mount,
    .surface {
      width: 100%;
      height: 100%;
      min-width: 0;
      min-height: 0;
    }
    .state {
      display: grid;
      overflow: auto;
      overflow-wrap: anywhere;
      place-items: center;
      padding: 1rem;
    }
  `;
}

declare global {
  interface HTMLElementEventMap {
    "cw:view-error": CustomEvent<{ viewId: string; error: unknown }>;
  }
  interface HTMLElementTagNameMap {
    "cw-workbench-view": CwWorkbenchView;
  }
}
