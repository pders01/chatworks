/**
 * Edit sidebar width, content width and font size without applying or persisting them.
 *
 * @module layout-preferences
 */
import { LitElement, css } from "lit";
import { customElement, property } from "lit/decorators.js";
import type { SettingKey } from "../../lib/layout-defaults.js";
import { browserStyles } from "../../styles.js";
import { layoutFields, layoutStyles } from "./layout-fields.js";

/** A single user edit. Widths use px; the font scale uses rem. */
export interface LayoutChangeDetail {
  key: SettingKey;
  value: string;
}

/**
 * The editor updates its local values and emits a bubbling, composed
 * `cw:layout-change` on each slider input. Only the host decides where
 * to apply or store the change. No configuration host is needed.
 */
@customElement("cw-layout-preferences")
export class CwLayoutPreferences extends LitElement {
  /**
   * Replace the object to load or reset preferences without emitting an event.
   * Missing or malformed values display the defaults (260px, 820px, 0.84rem).
   * Widths snap to the slider ranges; the font scale displays as 60–120%.
   */
  @property({ attribute: false }) values: Readonly<Partial<Record<SettingKey, string>>> = {};

  override render() {
    return layoutFields(
      (key) => this.values[key],
      (key, value) => {
        this.values = { ...this.values, [key]: value };
        this.dispatchEvent(
          new CustomEvent<LayoutChangeDetail>("cw:layout-change", {
            detail: { key, value },
            bubbles: true,
            composed: true,
          }),
        );
      },
    );
  }

  static override styles = css`
    ${browserStyles}
    ${layoutStyles}
    :host {
      display: block;
      min-inline-size: 0;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-layout-preferences": CwLayoutPreferences;
  }
  interface HTMLElementEventMap {
    "cw:layout-change": CustomEvent<LayoutChangeDetail>;
  }
}
