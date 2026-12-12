/**
 * Use `cw-workbench-switcher` to request navigation from a supplied list or switch registered views.
 *
 * @module workbench-switcher
 */
import { LitElement, css, html, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { WorkbenchRegistry } from "../../lib/workbench.js";
import { browserStyles } from "../../styles.js";
import { repeat } from "lit/directives/repeat.js";
import { RegistryBinding } from "./registry-binding.js";

/** One navigation choice, with a unique, stable ID. No renderer is required. */
export interface ViewChoice {
  id: string;
  title: string;
  icon?: string;
  description?: string;
}

export interface ViewSelectedDetail {
  id: string;
  region: string;
}

/** Emits bubbling, composed `cw:view-selected`. With direct choices, the host
 * decides whether to accept the request by assigning `selected`. */
@customElement("cw-workbench-switcher")
export class CwWorkbenchSwitcher extends LitElement {
  /** Caller order. An array (even empty) replaces registry navigation. Replace rather than mutate. */
  @property({ attribute: false }) views?: readonly ViewChoice[];
  /** Active ID for direct choices. Assigning this never emits a selection. */
  @property() selected = "";
  @property({ attribute: false }) registry?: WorkbenchRegistry;
  @property({ type: String }) region = "primary";
  @property({ type: String }) label = "Views";

  private readonly binding = new RegistryBinding(this, () =>
    this.views === undefined ? this.registry : undefined,
  );

  override render() {
    const { region, views: supplied, selected } = this;
    const registry = supplied === undefined ? this.registry : undefined;
    const views = supplied ?? registry?.views(region) ?? [];
    if (!views.length) return nothing;
    const active = registry?.activeView(region) ?? selected;
    const connection = this.binding.connection;
    const current = () =>
      this.isConnected &&
      this.binding.connection === connection &&
      this.region === region &&
      this.views === supplied &&
      (supplied ? this.selected === selected : this.registry === registry);
    const select = (view: ViewChoice, event: Event) => {
      if (!current() || !this.renderRoot.contains(event.currentTarget as Node)) return;
      const { id } = view;
      if (registry) {
        if (registry.view(id) !== view || registry.activeView(region) !== active) return;
        registry.openView(id);
        if (!current() || registry.view(id) !== view || registry.activeView(region) !== id) return;
      }
      this.dispatchEvent(
        new CustomEvent<ViewSelectedDetail>("cw:view-selected", {
          detail: { id, region },
          bubbles: true,
          composed: true,
        }),
      );
    };
    return html`
      <nav aria-label=${this.label} part="navigation">
        ${repeat(
          views,
          (view) => view,
          (view) => html`
            <button
              type="button"
              class=${active === view.id ? "active" : ""}
              part="item ${active === view.id ? "active" : ""}"
              aria-current=${active === view.id ? "page" : nothing}
              title=${view.description || view.title}
              @click=${(event: Event) => select(view, event)}
            >
              ${view.icon
                ? html`<span class="icon" part="icon" aria-hidden="true">${view.icon}</span>`
                : nothing}
              <span part="label">${view.title}</span>
            </button>
          `,
        )}
      </nav>
    `;
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: inline-flex;
      max-inline-size: 100%;
      min-width: 0;
    }
    nav {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.2rem;
      min-width: 0;
    }
    button {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
      max-inline-size: 100%;
      padding: 0 0.5rem;
      overflow-wrap: anywhere;
      cursor: pointer;
    }
    button.active [part="label"] {
      text-decoration: underline;
      text-underline-offset: 0.2em;
    }
    .icon {
      flex: none;
    }
    :focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }
  `;
}

declare global {
  interface HTMLElementEventMap {
    "cw:view-selected": CustomEvent<ViewSelectedDetail>;
  }
  interface HTMLElementTagNameMap {
    "cw-workbench-switcher": CwWorkbenchSwitcher;
  }
}
