/**
 * Display a bounded, already loaded history without a provider, router or diff reader.
 * @module commit-list
 */
import { LitElement, css, html } from "lit";
import { customElement, property } from "lit/decorators.js";
import { commitRows, commitRowStyles, visibleCommits, type CommitSummary } from "./commit-rows.js";
export type { CommitSummary } from "./commit-rows.js";

/** Selection request. The host owns the repository identity and accepted selection. */
export interface CommitSelectDetail {
  sha: string;
}

const full = (id: string) => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/.test(id);

/**
 * A controlled list. Listen for bubbling, composed `cw:commit-select`, then
 * assign the accepted SHA to `selected`. Filtering never changes selection.
 * Graph lines cover visible rows only. A missing parent does not establish a root.
 */
@customElement("cw-commit-list")
export class CwCommitList extends LitElement {
  /** Newest first, at most 400 unique lowercase full SHAs and 64 parents per row.
   * Replace the array to update it. Invalid or oversized lists show an error instead of a partial graph. */
  @property({ attribute: false }) commits: readonly CommitSummary[] = [];
  /** Full SHA to mark as selected. */
  @property() selected = "";
  /** Case-insensitive subject/author substring or SHA prefix. No additional reads. */
  @property() filter = "";

  override render() {
    const { commits, selected, filter } = this;
    if (commits.length > 400 || commits.some((c) => (c.parentShas?.length ?? 0) > 64))
      return html`<p role="alert">Provide at most 400 commits and 64 parents per commit.</p>`;
    if (
      commits.some((c) => !full(c.sha) || c.parentShas?.some((p) => !full(p))) ||
      new Set(commits.map((c) => c.sha)).size !== commits.length
    )
      return html`<p role="alert">
        Provide distinct commit IDs and use full lowercase SHAs for commits and parents.
      </p>`;
    const visible = visibleCommits(commits, filter);
    if (!visible.length)
      return html`<p role="status">
        ${commits.length ? "No matching commits." : "No commits supplied."}
      </p>`;
    return html`<ol role="list" aria-label="Commits" part="list">
      ${commitRows(visible, selected, (sha) => (event) => {
        if (
          !this.isConnected ||
          this.commits !== commits ||
          this.filter !== filter ||
          this.selected !== selected ||
          !this.renderRoot.contains(event.currentTarget as Node)
        )
          return;
        this.dispatchEvent(
          new CustomEvent<CommitSelectDetail>("cw:commit-select", {
            detail: { sha },
            bubbles: true,
            composed: true,
          }),
        );
      })}
    </ol>`;
  }

  static override styles = [
    commitRowStyles,
    css`
      :host {
        display: block;
        min-inline-size: 0;
        color: var(--reader-text, CanvasText);
        background: var(--reader-surface, Canvas);
        font: 14px/1.5 var(--reader-font, system-ui);
        --_row-muted: light-dark(#58665d, #b3bdb5);
        --_row-selected: light-dark(#eaf0eb, #273a2c);
        --_row-border: light-dark(#dce1dc, #57765e);
        --_row-focus: light-dark(#4e6b82, #a6cfee);
      }
      ol {
        margin: 0;
        padding: 4px;
      }
      button {
        box-sizing: border-box;
        font: inherit;
        color: inherit;
        cursor: pointer;
      }
      button:hover {
        background: var(--reader-selected, var(--_row-selected));
      }
      button:focus-visible {
        outline: 2px solid var(--reader-focus, var(--_row-focus));
        outline-offset: 2px;
      }
    `,
  ];
}
declare global {
  interface HTMLElementTagNameMap {
    "cw-commit-list": CwCommitList;
  }
  interface HTMLElementEventMap {
    "cw:commit-select": CustomEvent<CommitSelectDetail>;
  }
}
