/**
 * Display one supplied source note. No client, storage or mutation controls.
 * @module annotation-card
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import {
  annotationBody,
  annotationItem,
  annotationStyles,
  type AnnotationCardItem,
} from "./annotation-item.js";
export type { AnnotationCardItem } from "./annotation-item.js";

/**
 * Read a note and compare the original target with its supplied placement.
 * All note and source content is literal text. Supply host controls in the
 * `actions` slot. The card does not resolve anchors or emit mutation events.
 */
@customElement("cw-annotation-card")
export class CwAnnotationCard extends LitElement {
  /** Replace the item to close the original-text disclosure. Omit to render nothing. */
  @property({ attribute: false }) item?: AnnotationCardItem;

  override render() {
    const { item } = this;
    if (!item) return nothing;
    return html`${keyed(
      item,
      annotationItem(
        item,
        annotationBody(item.annotation.body),
        html`<slot name="actions"></slot>`,
      ),
    )}`;
  }

  static override styles = [
    annotationStyles,
    css`
      :host([hidden]) {
        display: none;
      }
      *,
      *::after,
      *::before {
        box-sizing: border-box;
      }
      :focus-visible {
        outline: 2px solid var(--_sa-accent);
        outline-offset: 3px;
      }

      ::slotted([slot="actions"]) {
        max-inline-size: 100%;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-annotation-card": CwAnnotationCard;
  }
}
