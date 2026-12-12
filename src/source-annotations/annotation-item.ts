import { browserStyles } from "../styles.js";
import { css, html, nothing, type TemplateResult } from "lit";
import type {
  SourceAnnotation,
  AnnotationPlacement,
  GitAnnotationTarget,
} from "@jpahd/source-annotations/contracts";

/** Display fields only. A ResolvedAnnotation is accepted unchanged.
 * Omit the quote and sensitive attribution fields when they must not be shown. */
export interface AnnotationCardItem {
  annotation: Pick<
    SourceAnnotation,
    "id" | "body" | "category" | "state" | "revision" | "author" | "createdAt"
  > & {
    target: Pick<
      GitAnnotationTarget,
      "commit" | "path" | "startLine" | "endLine" | "whitespace"
    > & {
      quote?: Pick<GitAnnotationTarget["quote"], "exact">;
    };
  };
  /** Host-computed projection. Omission does not imply an unchanged anchor. */
  placement?: AnnotationPlacement;
}

/** Original source, revision and optional current placement, without note text or attribution.
 * A resolved annotation can be assigned directly. Omit the quote to exclude the selected source. */
export interface AnnotationProvenanceItem {
  annotation: Pick<AnnotationCardItem["annotation"], "target" | "revision" | "createdAt">;
  /** A missing projection makes no claim about the current location. */
  placement?: AnnotationPlacement;
}

export function annotationBody(body: string) {
  return html`<p class="body" part="body">${body}</p>`;
}

export function originalQuote(quote?: { exact: string }) {
  return quote
    ? html`<details class="original" part="original">
        <summary>Original selected text</summary>
        <pre tabindex="0" role="document" aria-label="Original selected text">${quote.exact}</pre>
      </details>`
    : nothing;
}

export function annotationItem(
  { annotation, placement }: AnnotationCardItem,
  body: TemplateResult,
  actions: TemplateResult | typeof nothing,
) {
  return html`<article
    class="item ${annotation.state}"
    part="item"
    data-annotation-id=${annotation.id}
  >
    ${annotationHeader(annotation)} ${annotationPlacement(placement)} ${body}
    ${annotationProvenance(annotation)} ${actions}
  </article>`;
}

function annotationHeader(annotation: AnnotationCardItem["annotation"]) {
  return html`<div class="item-head" part="header">
    <span class="category">${annotation.category}</span>
    <span class="state-label">${annotation.state}</span>
    <span class="author"
      >${annotation.author.name} ·
      ${annotation.author.kind}${annotation.author.model
        ? ` · ${annotation.author.model}`
        : ""}${annotation.author.sessionId ? ` · ${annotation.author.sessionId}` : ""}</span
    >
  </div>`;
}

export function annotationPlacement(placement?: AnnotationPlacement) {
  return placement
    ? html`<div class="placement ${placement.status}" part="placement">
        <strong>${placementLabel(placement.status)}</strong>
        ${placementCoordinates(placement)}
        <span>Viewed at ${placement.ref.slice(0, 12)}</span>
        <span
          >${placement.reason ||
          "Anchor status is positional only; it does not validate meaning."}</span
        >
      </div>`
    : html`<div class="placement" part="placement">No placement supplied.</div>`;
}

export function annotationProvenance(annotation: AnnotationProvenanceItem["annotation"]) {
  return html`<div class="provenance" part="provenance">
      <span
        >${`Original ${annotation.target.commit.slice(0, 12)} · lines ${annotation.target.startLine}–${annotation.target.endLine}`}</span
      >
      <span>${annotation.target.path} · ${annotation.target.whitespace}</span>
      <span>revision ${annotation.revision} · ${formatDate(annotation.createdAt)}</span>
    </div>

    ${originalQuote(annotation.target.quote)}`;
}

function placementLabel(status: AnnotationPlacement["status"]): string {
  switch (status) {
    case "unchanged":
      return "Unchanged anchor";
    case "moved":
      return "Moved anchor — review location";
    case "stale":
      return "Stale anchor — source differs";
    case "unplaced":
      return "Unplaced anchor — no safe match";
  }
}

function placementCoordinates(placement: AnnotationPlacement): TemplateResult | typeof nothing {
  const { status, path, startLine, endLine } = placement;
  if (
    (status !== "unchanged" && status !== "moved") ||
    !path ||
    startLine === undefined ||
    endLine === undefined ||
    !Number.isSafeInteger(startLine) ||
    !Number.isSafeInteger(endLine) ||
    startLine < 1 ||
    endLine < startLine
  ) {
    return nothing;
  }
  return html`<span>Current ${path} · lines ${startLine}–${endLine}</span>`;
}

export function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString();
}

export const annotationStyles = css`
  ${browserStyles}
  :host {
    --_sa-bg: var(--sa-background, transparent);
    --_sa-surface: var(--sa-surface, transparent);
    --_sa-border: var(--sa-border, var(--_cw-border));
    --_sa-secondary: var(--sa-secondary, var(--_cw-muted));
    --_sa-accent: var(--sa-accent, currentColor);
    --_sa-danger: var(--sa-danger, light-dark(#b62b32, #ff9a9f));
    --_sa-warning: var(--sa-warning, light-dark(#856019, #e1bd77));
    --_sa-mono: var(--sa-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
    display: block;
    container: source-annotations / inline-size;
    min-inline-size: 0;
    min-block-size: 0;
    color: var(--sa-text, inherit);
    background: var(--_sa-bg);
    font-family: var(--sa-font, inherit);
    text-align: start;
  }

  .eyebrow,
  .category {
    color: var(--_sa-secondary);
    font-weight: 600;
  }
  .category {
    color: var(--_sa-accent);
  }

  .item,
  .create {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
    gap: 0.75rem;
  }
  .item-head,
  .actions,
  .range {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.5rem 0.75rem;
  }
  .state-label,
  .author,
  .placement-label {
    color: var(--_sa-secondary);
    font-size: 0.875em;
  }
  .author {
    margin-inline-start: auto;
  }
  .body {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
  .placement {
    display: grid;
    gap: 0.125rem;
    padding-inline-start: 0.75rem;
    border-inline-start: 2px solid var(--_sa-accent);
    background: var(--_sa-surface);
    font-size: 0.875em;
  }
  .placement.moved {
    border-color: var(--_sa-warning);
  }
  .placement.stale,
  .placement.unplaced {
    border-color: var(--_sa-danger);
  }
  .placement span,
  .provenance {
    color: var(--_sa-secondary);
  }
  .provenance {
    display: grid;
    gap: 0.125rem;
    font: 0.875em/1.65 var(--_sa-mono);
    overflow-wrap: anywhere;
  }
  summary {
    inline-size: fit-content;
    cursor: pointer;
    color: var(--_sa-secondary);
    font-size: 0.875em;
    min-block-size: 1.5rem;
  }
  .original pre,
  .preview pre {
    max-block-size: 8rem;
    margin: 0.5rem 0 0;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font: 0.875em/1.6 var(--_sa-mono);
  }
  .actions {
    justify-content: flex-end;
  }

  .resolved .category {
    color: var(--_sa-secondary);
  }

  @container source-annotations (inline-size < 560px) {
    .author {
      margin-inline-start: 0;
      inline-size: 100%;
    }
  }
`;
