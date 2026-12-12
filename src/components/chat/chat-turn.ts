/**
 * Render one message in `cw-chat-turn`. No session or transport is required.
 *
 * @module chat-turn
 */
import { LitElement, css, html, nothing } from "lit";
import { customElement, property } from "lit/decorators.js";
import { unsafeHTML } from "lit/directives/unsafe-html.js";
import { copyText } from "../../lib/clipboard.js";
import { fmtNum, MessageRole, type ToolEvent, type Turn } from "../../lib/chat-types.js";
import { browserStyles } from "../../styles.js";
import { speakerName } from "./turn-role.js";
import "./attachment.js";
import "./thinking-disclosure.js";
import "./tool-event.js";

/**
 * Presentation for one transport-free chat turn.
 *
 * Put an inline element in the `speaker` slot to replace the role name.
 * Removing it restores the name for the current role. This doesn't change
 * the turn's role, model metadata or body.
 *
 * Reply metadata shows only supplied counts and optional `costLabel` text.
 * The component never looks up rates or estimates a price from a model name.
 *
 * The `actions` slot accepts caller-owned controls. The `body` slot can replace
 * the normal text/HTML body, for example while the owning message list edits a
 * turn. Ordering, editing state, retry/regeneration policy, and scroll behavior
 * remain caller-owned. Failed assistant turns keep their body and show
 * “Response incomplete.” independently of the available actions. The marker
 * does not include the error text. Nested tool and thinking events bubble unchanged.
 */
@customElement("cw-chat-turn")
export class CwChatTurn extends LitElement {
  /** Message to render. Set this property directly; no attribute conversion is performed. */
  @property({ attribute: false }) turn?: Turn;

  private onContentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement | null;
    if (!target?.classList.contains("copy-code")) return;
    const text = target.closest(".code-block")?.querySelector("pre")?.textContent ?? "";
    if (!text) return;
    void copyText(target, text, "Code copied");
  }

  private renderBody(turn: Turn) {
    if (turn.role === MessageRole.ASSISTANT && !turn.streaming && turn.html) {
      return html`<div class="body md" part="body md">${unsafeHTML(turn.html)}</div>`;
    }
    const cursor = turn.streaming ? html`<span class="cursor" part="cursor">▍</span>` : nothing;
    // The body preserves whitespace, including any indentation in this template.
    return html`<div class="body" part="body">${turn.content}${cursor}</div>`;
  }

  private renderAttachments(turn: Turn) {
    if (!turn.attachments?.length) return nothing;
    return html`<div class="turn-attachments" part="turn-attachments" role="list">
      ${turn.attachments.map(
        (attachment) => html`<cw-attachment
          part="attachment"
          exportparts="attachment-chip, is-image, is-file, attachment-thumb, attachment-glyph, attachment-meta, attachment-name, attachment-size"
          .attachment=${attachment}
          list-item
        ></cw-attachment>`,
      )}
    </div>`;
  }

  private renderThinking(turn: Turn) {
    if (!turn.thinking) return nothing;
    return html`<cw-thinking-disclosure
      exportparts="thinking-block, is-streaming, thinking-head, thinking-label, thinking-caret, thinking-body"
      .thinking=${turn.thinking}
      .expanded=${!!turn.thinkingExpanded}
      .streaming=${!!turn.streaming}
    ></cw-thinking-disclosure>`;
  }

  private renderToolEvents(events: ToolEvent[]) {
    return html`<div class="tool-events" part="tool-events" role="list">
      ${events.map(
        (toolEvent) => html`<cw-tool-event
          exportparts="tool-event, running, done, error, tool-event-head, tool-dot, tool-dot--running, tool-dot--done, tool-dot--error, tool-name, tool-summary, tool-caret, tool-body, tool-body-label, tool-body-pre, is-error"
          .toolEvent=${toolEvent}
        ></cw-tool-event>`,
      )}
    </div>`;
  }

  private renderTokenInfo(turn: Turn) {
    if (turn.streaming) {
      return html`<div class="token-info" part="token-info">streaming...</div>`;
    }
    const usage: string[] = [];
    if (turn.tokensIn != null) usage.push(`${fmtNum(turn.tokensIn)} in`);
    if (turn.tokensOut != null) usage.push(`${fmtNum(turn.tokensOut)} out`);
    const cost = turn.costLabel?.trim();
    if (cost) usage.push(cost);
    if (!usage.length) return nothing;
    return html`<div class="token-info" part="token-info">${usage.join(" · ")}</div>`;
  }

  override render() {
    const turn = this.turn;
    if (!turn) return nothing;

    const roleClass =
      turn.role === MessageRole.USER
        ? "user"
        : turn.role === MessageRole.ASSISTANT
          ? "assistant"
          : "system";
    const label = speakerName(turn.role).toLowerCase();
    const body = this.renderBody(turn);

    return html`<article
      class=${`turn ${roleClass}`}
      part=${`turn ${roleClass}`}
      @click=${this.onContentClick}
    >
      <div class="turn-header">
        <div class="turn-label" part="turn-label">
          <slot name="speaker">${label}</slot>${turn.role !== MessageRole.USER && turn.model
            ? html`<span class="turn-model" part="turn-model">${turn.model.toLowerCase()}</span>`
            : nothing}
        </div>
        <slot class="turn-actions" part="turn-actions" name="actions"></slot>
      </div>
      ${turn.role === MessageRole.USER
        ? html`${this.renderAttachments(turn)}<slot name="body">${body}</slot> ${turn.warnings
              ?.length
              ? html`<div class="turn-warnings" part="turn-warnings" role="status">
                  ${turn.warnings.map(
                    (warning) => html`<div class="turn-warning" part="turn-warning">
                      ⚠ ${warning}
                    </div>`,
                  )}
                </div>`
              : nothing}`
        : html`${this.renderThinking(turn)}
            ${turn.tools?.length ? this.renderToolEvents(turn.tools) : nothing}
            <slot name="body">${body}</slot>
            ${turn.role === MessageRole.ASSISTANT && !turn.streaming && turn.error
              ? html`<strong class="incomplete">Response incomplete.</strong>`
              : nothing}
            ${this.renderTokenInfo(turn)}`}
    </article>`;
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: block;
      min-width: 0;
    }
    .turn-header,
    .turn-actions,
    .turn-label {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
      min-inline-size: 0;
    }
    .turn-header {
      margin-block-end: var(--space-2, 0.5rem);
    }
    .turn-actions {
      margin-inline-start: auto;
      gap: 4px;
    }
    ::slotted([slot="actions"]) {
      min-block-size: 2.25rem;
      min-inline-size: 2.25rem;
      padding: 2px 8px;
      font: inherit;
    }
    ::slotted(button[slot="actions"]:not(:disabled)) {
      cursor: pointer;
    }
    .turn-label {
      overflow-wrap: anywhere;
      font-weight: 650;
    }
    .turn-model {
      color: var(--_cw-muted);
      font-size: 0.875em;
      font-weight: 400;
    }
    .turn-model::before {
      content: "·";
      margin-right: var(--space-2, 0.5rem);
    }
    .body {
      white-space: pre-wrap;
      word-break: break-word;
    }
    .body.md {
      white-space: normal;
    }
    .body.md > *:first-child {
      margin-top: 0;
    }
    .body.md > *:last-child {
      margin-bottom: 0;
    }
    .body.md p {
      margin: 0.55em 0;
    }
    .body.md ul,
    .body.md ol {
      margin: 0.55em 0;
      padding-left: 1.4em;
    }
    .body.md li {
      margin: 0.2em 0;
    }
    .body.md h1,
    .body.md h2,
    .body.md h3,
    .body.md h4 {
      margin: 1em 0 0.4em;
    }
    .body.md code {
      padding: 0.08em 0.4em;
    }
    .body.md pre {
      margin: 0.8em 0;
      padding: 0.9rem 1.1rem;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
    }
    .body.md pre code {
      padding: 0;
    }
    .body.md .diff-block {
      margin: 0.8em 0;
      overflow: hidden;
    }
    .body.md .diff-block > summary {
      padding-block: var(--space-1, 0.25rem);
    }
    .body.md .diff-block > pre,
    .body.md .diff-block > .shiki {
      margin: 0;
    }
    .body.md blockquote {
      margin: 0.7em 0;
      padding: 0.1em 0.95em;
    }
    .body.md hr {
      margin: 1.2em 0;
    }
    .body.md table {
      border-collapse: collapse;
      margin: 0.7em 0;
    }
    .body.md th,
    .body.md td {
      padding: 0.35em 0.7em;
      text-align: left;
    }
    .md .code-block {
      display: flex;
      flex-wrap: wrap;
      align-items: flex-start;
      margin-block: 0.8em;
    }
    .md .code-block > pre {
      flex: 1 1 auto;
      min-inline-size: 0;
      margin: 0;
    }
    .md .copy-code {
      margin-inline-start: auto;
      padding: 2px 8px;
      cursor: pointer;
    }
    .md .copy-code:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }
    .cursor {
      display: inline-block;
      margin-left: 0.1ch;
      width: 0.5ch;
    }
    .incomplete {
      display: block;
      margin-block-start: var(--space-2, 0.5rem);
      overflow-wrap: anywhere;
    }
    .token-info {
      overflow-wrap: anywhere;
      margin-top: var(--space-2, 0.5rem);
      color: var(--_cw-muted);
      font-size: 0.875em;
    }
    .turn-attachments {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
      margin-top: var(--space-2, 0.5rem);
    }
    .turn-warnings {
      margin-top: var(--space-2, 0.5rem);
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .tool-events {
      margin: var(--space-2, 0.5rem) 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-chat-turn": CwChatTurn;
  }
}
