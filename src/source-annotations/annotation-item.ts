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
    <div class="item-head" part="header">
      <span class="category">${annotation.category}</span>
      <span class="state-label">${annotation.state}</span>
      <span class="author"
        >${annotation.author.name} ·
        ${annotation.author.kind}${annotation.author.model
          ? ` · ${annotation.author.model}`
          : ""}${annotation.author.sessionId ? ` · ${annotation.author.sessionId}` : ""}</span
      >
    </div>

    ${placement
      ? html`<div class="placement ${placement.status}" part="placement">
          <strong>${placementLabel(placement.status)}</strong>
          ${placementCoordinates(placement)}
          <span>Viewed at ${placement.ref.slice(0, 12)}</span>
          <span
            >${placement.reason ||
            "Anchor status is positional only; it does not validate meaning."}</span
          >
        </div>`
      : html`<div class="placement" part="placement">No placement supplied.</div>`}
    ${body}
    <div class="provenance" part="provenance">
      <span
        >${`Original ${annotation.target.commit.slice(0, 12)} · lines ${annotation.target.startLine}–${annotation.target.endLine}`}</span
      >
      <span>${annotation.target.path} · ${annotation.target.whitespace}</span>
      <span>revision ${annotation.revision} · ${formatDate(annotation.createdAt)}</span>
    </div>

    ${originalQuote(annotation.target.quote)} ${actions}
  </article>`;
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
  if (!placement.path || placement.startLine === undefined || placement.endLine === undefined) {
    return nothing;
  }
  return html`<span
    >Current ${placement.path} · lines ${placement.startLine}–${placement.endLine}</span
  >`;
}

export function formatDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? value : date.toLocaleDateString();
}

export const annotationStyles = css`
  :host {
    --_sa-bg: var(--sa-background, light-dark(#ffffff, #141414));
    --_sa-surface: var(--sa-surface, light-dark(#fafafa, #191919));
    --_sa-muted: var(--sa-muted-surface, light-dark(#f5f5f5, #202020));
    --_sa-border: var(--sa-border, light-dark(#e8e8e8, #303030));
    --_sa-text: var(--sa-text, light-dark(#202020, #ededed));
    --_sa-secondary: var(--sa-secondary, light-dark(#686868, #a4a4a4));
    --_sa-accent: var(--sa-accent, light-dark(#245edb, #91b5ff));
    --_sa-on-accent: var(--sa-on-accent, light-dark(#ffffff, #101d38));
    --_sa-danger: var(--sa-danger, light-dark(#b62b32, #ff9a9f));
    --_sa-warning: var(--sa-warning, light-dark(#856019, #e1bd77));
    --_sa-mono: var(--sa-mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace);
    display: block;
    container: source-annotations / inline-size;
    min-inline-size: 0;
    min-block-size: 0;
    color: var(--_sa-text);
    background: var(--_sa-bg);
    font: 400 0.875rem/1.6 var(--sa-font, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    text-align: start;
    -webkit-font-smoothing: antialiased;
  }

  .eyebrow,
  .category {
    color: var(--_sa-secondary);
    font-size: 0.6875rem;
    font-weight: 500;
    letter-spacing: 0.065em;
    text-transform: uppercase;
  }
  .category {
    color: var(--_sa-accent);
  }

  .item,
  .create {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    overflow-wrap: anywhere;
    gap: 0.875rem;
    padding: 1.25rem;
    border: 1px solid var(--_sa-border);
    border-radius: 8px;
    background: var(--_sa-bg);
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
    font-size: 0.75rem;
  }
  .author {
    margin-inline-start: auto;
  }
  .body {
    margin: 0;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    line-height: 1.65;
  }
  .placement {
    display: grid;
    gap: 0.125rem;
    padding: 0.75rem;
    border-inline-start: 2px solid var(--_sa-accent);
    background: var(--_sa-surface);
    font-size: 0.75rem;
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
    font: 0.6875rem/1.65 var(--_sa-mono);
    overflow-wrap: anywhere;
  }
  summary {
    inline-size: fit-content;
    cursor: pointer;
    color: var(--_sa-secondary);
    font-size: 0.75rem;
    min-block-size: 1.5rem;
  }
  .original pre,
  .preview pre {
    max-block-size: 8rem;
    margin: 0.5rem 0 0;
    overflow: auto;
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    font: 0.75rem/1.6 var(--_sa-mono);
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
