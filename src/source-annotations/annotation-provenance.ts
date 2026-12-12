/**
 * Compare a note's recorded target with a supplied placement without displaying the note.
 * @module annotation-provenance
 */
import { LitElement, html, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { keyed } from "lit/directives/keyed.js";
import {
  annotationPlacement,
  annotationProvenance,
  annotationStyles,
  type AnnotationProvenanceItem,
} from "./annotation-item.js";

export type { AnnotationProvenanceItem } from "./annotation-item.js";

/**
 * Render the current placement, original target and optional literal quotation.
 * Supply an outer disclosure in the host if desired. This element performs no
 * reads or placement checks against source and has no mutation controls.
 */
@customElement("cw-annotation-provenance")
export class CwAnnotationProvenance extends LitElement {
  /** Replace the item to close the quote, or clear it to render nothing.
   * Omit the quote entirely if the viewer must not receive the source text. */
  @property({ attribute: false }) item?: AnnotationProvenanceItem;

  override render() {
    const { item } = this;
    if (!item) return nothing;
    return html`${keyed(
      item,
      html`<div class="item">
        ${annotationPlacement(item.placement)} ${annotationProvenance(item.annotation)}
      </div>`,
    )}`;
  }

  static override styles = annotationStyles;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-annotation-provenance": CwAnnotationProvenance;
  }
}
