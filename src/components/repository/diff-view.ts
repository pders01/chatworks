/**
 * Show a unified patch in `cw-diff-view`. Obtain the patch and its completeness information before rendering.
 *
 * @module diff-view
 */
import { LitElement, css, html, nothing, type TemplateResult } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import {
  addLineNumbers,
  extractDiffLineHtml,
  highlightWordDiffs,
  parseUnifiedDiff,
  splitDiffHtml,
  type ParsedDiff,
  type ParsedDiffFile,
  type ParsedDiffHunk,
  type ParsedDiffLine,
  type SplitDiffRow,
} from "../../lib/diff.js";
import { highlight, plainCodeHtml } from "../../lib/highlight.js";
import "../primitives/loading-indicator.js";
import { browserStyles } from "../../styles.js";

/**
 * Transport-independent unified diff renderer.
 *
 * Consumers own fetching and pass a complete patch through `rawDiff`.
 * The component parses patch semantics before rendering stable gutters,
 * optional host-provided highlighting, word-level changes, and a split layout.
 */
@customElement("cw-diff-view")
export class CwDiffView extends LitElement {
  @property({ type: String }) rawDiff = "";
  @property({ type: Boolean }) split = false;
  @property({ type: Boolean, reflect: true }) wrap = false;
  /** Include Git file headers and object IDs in either layout. Mode and rename changes remain visible by default. */
  @property({ type: Boolean, attribute: "show-metadata" }) showMetadata = false;
  /** True when the host stopped fetching before the complete patch was returned. */
  @property({ type: Boolean }) truncated = false;
  @property({ type: String }) emptyLabel = "no changes";
  /** Accessible name for the focusable diff scroller. */
  @property({ type: String }) label = "Code changes";

  @state() private phase: "empty" | "loading" | "ready" | "error" = "empty";
  @state() private rendered = "";
  @state() private parsed: ParsedDiff = { files: [] };
  @state() private highlightedLines: string[] = [];
  @state() private error = "";
  private generation = 0;
  private refreshOnConnect = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // On reinsertion the host may have replaced its syntax highlighter.
    this.refreshOnConnect = true;
    this.requestUpdate();
  }

  protected override willUpdate(changed: Map<string, unknown>): void {
    // The initial patch can arrive after connection but before the first render.
    if (this.isConnected && (this.refreshOnConnect || changed.has("rawDiff"))) {
      this.refreshOnConnect = false;
      void this.highlight();
    }
  }

  private async highlight(): Promise<void> {
    const generation = ++this.generation;
    const rawDiff = this.rawDiff;
    if (!rawDiff) {
      this.phase = "empty";
      this.rendered = "";
      this.parsed = { files: [] };
      this.highlightedLines = [];
      this.error = "";
      return;
    }

    this.phase = "loading";
    this.error = "";
    const parsed = parseUnifiedDiff(rawDiff);
    try {
      let highlighted = await highlight(rawDiff, "diff");
      if (generation !== this.generation || rawDiff !== this.rawDiff) return;
      highlighted = highlightWordDiffs(highlighted);
      this.parsed = parsed;
      this.highlightedLines = extractDiffLineHtml(highlighted);
      this.rendered = addLineNumbers(highlighted);
      this.phase = "ready";
    } catch (error) {
      if (generation !== this.generation || rawDiff !== this.rawDiff) return;
      this.error = error instanceof Error ? error.message : String(error);
      this.phase = "error";
    }
  }

  override render() {
    if (this.phase === "loading") {
      return html`<cw-loading-banner heading="rendering diff…"></cw-loading-banner>`;
    }
    if (this.phase === "error") return html`<p class="error" part="error">${this.error}</p>`;
    if (this.phase === "empty" || !this.rendered) {
      return html`<div class="empty" part="empty">${this.emptyLabel}</div>`;
    }
    return html`
      <div class="viewport" part="viewport" role="region" aria-label=${this.label} tabindex="0">
        ${this.truncated
          ? html`<div class="truncated" part="truncated" role="status">
              Diff preview truncated. Remaining changes are not shown.
            </div>`
          : nothing}
        ${this.split ? this.renderSplit() : this.renderUnified()}
      </div>
    `;
  }

  private renderSplit(): TemplateResult {
    const files = this.parsed.files;
    const mixed = files.some((file) => file.binary);
    // Index the numbered output once. Only parsed metadata is eligible for
    // filtering: a changed source line can itself start with "--- " or "+++ ".
    const container = document.createElement("div");
    container.innerHTML = this.rendered;
    const count = this.rawDiff.replace(/\r\n?/g, "\n").split("\n").length;
    let lines = container.querySelectorAll("code .line");
    if (lines.length !== count && !(this.rawDiff.endsWith("\n") && lines.length === count - 1)) {
      // A custom highlighter without line wrappers cannot be sliced by source index.
      container.innerHTML = addLineNumbers(plainCodeHtml(this.rawDiff, "diff"));
      lines = container.querySelectorAll("code .line");
    }
    return html`<div class=${mixed ? "diff split mixed-split" : "diff split"} part="diff split">
      ${files.map((file) => {
        if (file.binary || !file.hunks.length) return this.renderFile(file, files.length > 1);
        const rows = visibleMetadata(file, this.showMetadata).map(
          ({ sourceIndex }) => lines[sourceIndex].outerHTML,
        );
        for (const hunk of file.hunks) {
          rows.push(lines[hunk.sourceIndex].outerHTML);
          for (const line of hunk.lines) rows.push(lines[line.sourceIndex].outerHTML);
        }
        const path = filePath(file);
        return html`<section class="file split-file" part="file">
          ${files.length > 1 && path
            ? html`<div class="file-label" part="file-label">${path}</div>`
            : nothing}
          ${this.renderSplitTable(`<code>${rows.join("")}</code>`)}
        </section>`;
      })}
    </div>`;
  }

  private renderSplitTable(rendered: string): TemplateResult {
    return html`<table>
      <colgroup>
        <col />
        <col />
      </colgroup>
      <tbody>
        ${splitDiffHtml(rendered).map(
          (row) => html`
            <tr>
              ${this.renderSplitSide("old", row)} ${this.renderSplitSide("new", row)}
            </tr>
          `,
        )}
      </tbody>
    </table>`;
  }

  private renderSplitSide(side: "old" | "new", row: SplitDiffRow): TemplateResult {
    const content = side === "old" ? row.left : row.right;
    const kind = side === "old" ? row.leftKind : row.rightKind;
    const counterpartKind = side === "old" ? row.rightKind : row.leftKind;
    // Tokens: structural `side old|new`, then a change kind on real edited
    // lines, or `filler` when this side is empty padding opposite a change.
    const tokens = kind
      ? `side ${side} ${kind}`
      : !content && counterpartKind
        ? `side ${side} filler`
        : `side ${side}`;
    return html`<td class=${tokens} part=${tokens}>${content ? unsafeHTML(content) : nothing}</td>`;
  }

  private renderUnified(): TemplateResult {
    const multipleFiles = this.parsed.files.length > 1;
    return html`<div class="diff unified" part="diff unified">
      ${this.parsed.files.map((file) => this.renderFile(file, multipleFiles))}
    </div>`;
  }

  private renderFile(file: ParsedDiffFile, showFileLabel: boolean): TemplateResult {
    const metadata = visibleMetadata(file, this.showMetadata);
    const path = filePath(file);
    return html`<section class="file" part="file">
      ${(showFileLabel || file.binary) && path
        ? html`<div class="file-label" part="file-label">${path}</div>`
        : nothing}
      ${metadata.map(
        (line) => html`<div class="metadata" part="metadata">
          <code>${this.lineHtml(line.sourceIndex, line.content)}</code>
        </div>`,
      )}
      ${file.binary
        ? html`<div class="file-state binary" part="file-state binary">
            <strong>Binary file changed</strong>
            <span>No text preview is available for this file.</span>
          </div>`
        : file.hunks.map((hunk) => this.renderHunk(hunk))}
      ${!file.binary && file.hunks.length === 0 && metadata.length === 0
        ? html`<div class="no-text-change" part="no-text-change">no textual changes</div>`
        : nothing}
    </section>`;
  }

  private renderHunk(hunk: ParsedDiffHunk): TemplateResult {
    const oldRange = formatRange(hunk.oldStart, hunk.oldCount);
    const newRange = formatRange(hunk.newStart, hunk.newCount);
    return html`<section class="hunk-section" part="hunk-section">
      <div class="hunk" part="hunk">
        <span class="hunk-range" part="hunk-range">${oldRange} → ${newRange}</span>
        <span class="hunk-context" part="hunk-context">${hunk.context || "changed lines"}</span>
      </div>
      ${hunk.lines.map((line) => this.renderLine(line))}
    </section>`;
  }

  private renderLine(line: ParsedDiffLine): TemplateResult {
    const marker = line.kind === "addition" ? "+" : line.kind === "deletion" ? "−" : "";
    return html`<div class="line ${line.kind}" part="line ${line.kind}">
      <span class="gutter old-line" part="gutter old-line">${line.oldLine ?? ""}</span>
      <span class="gutter new-line" part="gutter new-line">${line.newLine ?? ""}</span>
      <span class="marker" part="marker ${line.kind}-marker" aria-hidden="true">${marker}</span>
      <code class="code" part="code">${this.lineHtml(line.sourceIndex, line.content)}</code>
    </div>`;
  }

  private lineHtml(sourceIndex: number, fallback: string) {
    const highlighted = this.highlightedLines[sourceIndex];
    return highlighted === undefined ? fallback : unsafeHTML(highlighted);
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: block;
      min-width: 0;
      min-height: 0;
      overflow: hidden;
    }
    .diff {
      font-family: ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace;
      font-size: 0.875em;
      line-height: 1.5;
      padding-block-end: 0.5rem;
    }
    .word-add,
    .word-del {
      color: inherit;
      background: color-mix(in srgb, currentColor 12%, transparent);
      text-decoration: underline;
      text-underline-offset: 0.15em;
    }
    .error {
      margin: 0;
      padding: var(--space-4, 1rem);
    }
    .empty,
    .no-text-change {
      display: grid;
      min-height: 8rem;
      place-items: center;
    }
    .truncated {
      position: sticky;
      top: 0;
      left: 0;
      z-index: 3;
      width: 100%;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      box-sizing: border-box;
      border-block-end: 1px solid var(--_cw-border);
      background: Canvas;
      color: CanvasText;
    }
    .file-state {
      position: sticky;
      left: 0;
      display: grid;
      min-height: 8rem;
      place-content: center;
      gap: var(--space-1, 0.25rem);
      padding: var(--space-4, 1rem);
      box-sizing: border-box;
      text-align: center;
    }
    .file-state span {
      color: var(--_cw-muted);
    }
    .viewport {
      width: 100%;
      height: 100%;
      min-height: 0;
      overflow: auto;
      box-sizing: border-box;
    }
    .viewport:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
    .unified {
      width: max-content;
      min-width: 100%;
    }
    :host([wrap]) .unified {
      width: 100%;
    }
    .file-label {
      position: sticky;
      left: 0;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      border-block-end: 1px solid var(--_cw-border);
      background: Canvas;
      color: CanvasText;
      font-weight: 650;
    }
    .metadata {
      position: sticky;
      left: 0;
      width: max-content;
      min-width: 100%;
      padding: 0.18rem var(--space-4, 1rem) 0.18rem calc(10ch + 1.5rem + var(--space-3, 0.75rem));
      box-sizing: border-box;
    }
    .metadata code {
      white-space: pre;
    }
    .hunk-section + .hunk-section {
      margin-top: var(--space-2, 0.5rem);
    }
    .hunk {
      position: sticky;
      left: 0;
      display: flex;
      width: max-content;
      min-width: 100%;
      gap: var(--space-3, 0.75rem);
      padding: 0.375rem var(--space-3, 0.75rem);
      box-sizing: border-box;
      color: var(--_cw-muted);
      background: color-mix(in srgb, currentColor 6%, transparent);
      margin-block-end: 0.25rem;
    }
    .hunk-range {
      flex: none;
    }
    .hunk-context {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .line {
      display: grid;
      grid-template-columns: 5ch 5ch 1.5rem max-content;
      width: 100%;
      min-height: 1.75em;
      box-sizing: border-box;
    }
    :host([wrap]) .line {
      grid-template-columns: 5ch 5ch 1.5rem minmax(0, 1fr);
    }
    .gutter,
    .marker {
      position: sticky;
      z-index: 1;
      display: block;
      padding: 0.12rem var(--space-2, 0.5rem);
      box-sizing: border-box;
      user-select: none;
    }
    .gutter,
    .ln-old,
    .ln-new {
      color: var(--_cw-muted);
    }
    .gutter {
      text-align: right;
    }
    .old-line {
      left: 0;
    }
    .new-line {
      left: 5ch;
    }
    .marker {
      left: 10ch;
      padding-right: 0;
      padding-left: 0;
      text-align: center;
    }
    .code {
      display: block;
      min-width: 0;
      padding: 0.12rem var(--space-4, 1rem) 0.12rem var(--space-3, 0.75rem);
      white-space: pre;
    }
    :host([wrap]) .code {
      overflow-wrap: anywhere;
      white-space: pre-wrap;
    }
    .ln-old,
    .ln-new {
      display: inline-block;
      min-width: 3ch;
      padding-right: var(--space-2, 0.5rem);
      text-align: right;
      user-select: none;
    }
    .ln-old::before {
      content: attr(data-n);
    }
    .ln-new::before {
      content: attr(data-n);
    }
    .split {
      width: 100%;
      min-width: 720px;
    }
    .mixed-split > .file + .file {
      border-block-start: 1px solid var(--_cw-border);
    }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }
    col {
      width: 50%;
    }
    .side {
      padding: 2px var(--space-3, 0.75rem);
      vertical-align: top;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .side.old .ln-new,
    .side.new .ln-old {
      visibility: hidden;
    }
  `;
}

function filePath(file: ParsedDiffFile): string {
  return file.newPath || file.oldPath;
}

function visibleMetadata(file: ParsedDiffFile, showMetadata: boolean): ParsedDiffFile["metadata"] {
  const lines = file.binary ? metadataBeforeBinaryPayload(file.metadata) : file.metadata;
  return showMetadata
    ? lines
    : lines.filter(({ content }) => !isBoilerplateMetadata(content) && !isBinaryMetadata(content));
}

function isBoilerplateMetadata(line: string): boolean {
  return /^(diff --git |index |--- |\+\+\+ )/.test(line);
}

function isBinaryMetadata(line: string): boolean {
  return (
    line === "GIT binary patch" ||
    /^Binary files .+ and .+ differ$/.test(line) ||
    /^Binary file .+ has changed$/.test(line)
  );
}

function metadataBeforeBinaryPayload(
  metadata: ParsedDiffFile["metadata"],
): ParsedDiffFile["metadata"] {
  const payloadStart = metadata.findIndex(({ content }) => content === "GIT binary patch");
  return payloadStart < 0 ? metadata : metadata.slice(0, payloadStart + 1);
}

function formatRange(start: number, count: number): string {
  return count === 1 ? String(start) : `${start}–${start + Math.max(0, count - 1)}`;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-diff-view": CwDiffView;
  }
}
