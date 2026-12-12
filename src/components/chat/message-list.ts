/**
 * Use `cw-message-list` to display an ordered transcript. The parent supplies the turns.
 *
 * @module message-list
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import { copyText } from "../../lib/clipboard.js";
import { type Turn, MessageRole } from "../../lib/chat-types.js";
import type { ToggleThinkingDetail, ToggleToolEventDetail } from "../../lib/events.js";
import { browserStyles } from "../../styles.js";
import { retryableReply } from "./turn-role.js";
import "./chat-turn.js";

const defaultLabel = "Chat messages";

/** Built-in controls that the host can offer for eligible turns. */
export type MessageAction = "copy" | "edit" | "retry" | "regenerate";

/**
 * Render an ordered transcript without a service. Replace the turns array
 * when content changes. Apply the updater in `gc:update-turns` to your latest
 * array for thinking and tool disclosures. Edit, retry and regenerate emit
 * intents, not requests to a chat service.
 */
@customElement("cw-message-list")
export class GcMessageList extends LitElement {
  /** Accessible name of the transcript log. Omitted or blank labels use “Chat messages”. */
  @property() label = defaultLabel;
  @property({ type: Array }) turns: Turn[] = [];
  @property({ type: Boolean }) sending = false;

  /** Omit for all eligible controls, use ["copy"] for an archive or [] for none. */
  @property({ attribute: false }) actions?: readonly MessageAction[];

  @state() private editingTurn?: Turn;

  private allows(action: MessageAction) {
    return !this.actions || this.actions.includes(action);
  }

  private canEdit(turn: Turn) {
    const pair = this.editablePair();
    return !!pair && this.turns[pair.userIdx] === turn && this.allows("edit");
  }

  override willUpdate() {
    if (this.editingTurn && !this.canEdit(this.editingTurn)) this.cancelEdit();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.cancelEdit();
  }

  // True when the messages pane is scrolled within 64px of its bottom.
  private scrollPinnedToBottom = true;

  private onScroll = (e: Event) => {
    const pane = e.currentTarget as HTMLElement;
    const nearBottomPx = 64;
    this.scrollPinnedToBottom =
      pane.scrollHeight - pane.scrollTop - pane.clientHeight <= nearBottomPx;
  };

  scrollToBottom() {
    if (!this.scrollPinnedToBottom) return;
    requestAnimationFrame(() => {
      const pane = this.renderRoot.querySelector(".messages");
      if (pane && this.isConnected && this.scrollPinnedToBottom) pane.scrollTop = pane.scrollHeight;
    });
  }

  pinToBottom() {
    this.scrollPinnedToBottom = true;
  }

  override render() {
    return html`
      <div
        class="messages"
        part="messages"
        role="log"
        aria-live="polite"
        aria-label=${this.label?.trim() || defaultLabel}
        @scroll=${this.onScroll}
      >
        <div class="messages-inner" part="messages-inner">
          ${repeat(
            this.turns,
            (t) => t.id,
            (t) => this.renderTurn(t),
          )}
        </div>
      </div>
    `;
  }

  private renderTurn(t: Turn) {
    const pair = this.editablePair();
    const turns = this.turns;
    // The same turns can outlive several sets of action buttons and editors.
    const current = (event: Event) =>
      this.isConnected &&
      this.turns === turns &&
      this.renderRoot.contains(event.currentTarget as Node);
    const isEditing = this.editingTurn === t;
    const isEditable = this.canEdit(t);
    const isRegeneratable =
      this.allows("regenerate") && !!pair && this.turns[pair.assistantIdx] === t;
    const isRetryable = this.allows("retry") && !this.sending && retryableReply(turns) === t;

    return html`<cw-chat-turn
      data-turn-id=${t.id}
      exportparts="turn, user, assistant, system, turn-label, turn-model, turn-actions, body, md, cursor, turn-attachments, turn-warnings, turn-warning, token-info, thinking-block, is-streaming, thinking-head, thinking-label, thinking-caret, thinking-body, tool-events, tool-event, running, done, error, tool-event-head, tool-dot, tool-dot--running, tool-dot--done, tool-dot--error, tool-name, tool-summary, tool-caret, tool-body, tool-body-label, tool-body-pre, is-error, attachment, attachment-chip, is-image, is-file, attachment-thumb, attachment-glyph, attachment-meta, attachment-name, attachment-size"
      .turn=${t}
      @gc:toggle-thinking=${(e: CustomEvent<ToggleThinkingDetail>) => {
        if (current(e)) this.toggleThinking(e);
      }}
      @gc:toggle-tool-event=${(e: CustomEvent<ToggleToolEventDetail>) => {
        if (current(e)) this.toggleToolEvent(e);
      }}
    >
      ${isEditable && !isEditing
        ? html`<button
            slot="actions"
            class="turn-action"
            part="turn-action"
            @click=${(event: Event) => {
              if (current(event) && this.canEdit(t)) this.beginEdit(t);
            }}
            aria-label="Edit message and resend"
            title="Edit message and resend"
          >
            edit
          </button>`
        : nothing}
      ${t.role === MessageRole.USER || !t.streaming
        ? html`${isRetryable
            ? html`<button
                slot="actions"
                class="turn-action primary"
                part="turn-action primary"
                @click=${(event: Event) => {
                  if (current(event) && !this.sending && this.allows("retry"))
                    this.fire("gc:retry", {});
                }}
                aria-label="Retry"
                title="Retry"
              >
                retry
              </button>`
            : nothing}
          ${isRegeneratable
            ? html`<button
                slot="actions"
                class="turn-action"
                part="turn-action"
                @click=${(event: Event) => {
                  if (current(event) && !this.sending && this.allows("regenerate"))
                    this.fire("gc:regenerate", {});
                }}
                aria-label="Regenerate response"
                title="Regenerate response"
              >
                regenerate
              </button>`
            : nothing}
          ${this.allows("copy")
            ? html`<button
                slot="actions"
                class="turn-action"
                part="turn-action"
                @click=${(event: Event) => {
                  if (current(event) && this.allows("copy")) this.copyTurn(event, t);
                }}
                aria-label="Copy message"
                title="Copy message"
              >
                copy
              </button>`
            : nothing}`
        : nothing}
      ${isEditing ? this.renderEditTurn(t, current) : nothing}
    </cw-chat-turn>`;
  }

  private toggleThinking(event: CustomEvent<ToggleThinkingDetail>) {
    const id = (event.currentTarget as HTMLElement).dataset.turnId;
    if (!id) return;
    const { expanded } = event.detail;
    this.fire("gc:update-turns", {
      updater: (turns: Turn[]) =>
        turns.map((t) => (t.id === id ? { ...t, thinkingExpanded: expanded } : t)),
    });
  }

  private toggleToolEvent(event: CustomEvent<ToggleToolEventDetail>) {
    const id = (event.currentTarget as HTMLElement).dataset.turnId;
    if (!id) return;
    const { toolEvent, expanded } = event.detail;
    this.fire("gc:update-turns", {
      updater: (turns: Turn[]) =>
        turns.map((t) =>
          t.id === id && t.tools
            ? {
                ...t,
                tools: t.tools.map((candidate) =>
                  candidate.id === toolEvent.id ? { ...candidate, expanded } : candidate,
                ),
              }
            : t,
        ),
    });
  }

  private renderEditTurn(t: Turn, current: (event: Event) => boolean) {
    const active = (event: Event) => current(event) && this.editingTurn === t && this.canEdit(t);
    const rows = Math.max(2, Math.min(12, t.content.split("\n").length));
    return html`
      <div slot="body" class="body edit" part="body edit">
        <textarea
          class="edit-input"
          part="edit-input"
          aria-label="Edit message"
          rows=${rows}
          .value=${t.content}
          @keydown=${(e: KeyboardEvent) => {
            if (!active(e) || e.isComposing || (e.key === "Enter" && e.keyCode === 229)) return;
            if (e.key === "Escape") {
              e.preventDefault();
              this.cancelEdit(true);
            } else if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              const v = (e.target as HTMLTextAreaElement).value;
              this.commitEdit(t, v);
            }
          }}
          @input=${(e: Event) => {
            const ta = e.target as HTMLTextAreaElement;
            ta.style.height = "auto";
            ta.style.height = `${ta.scrollHeight}px`;
          }}
        ></textarea>
        <div class="edit-actions" part="edit-actions">
          <button
            class="turn-action"
            part="turn-action"
            @click=${(e: Event) => {
              if (active(e)) this.cancelEdit(true);
            }}
          >
            cancel
          </button>
          <button
            class="turn-action primary"
            part="turn-action primary"
            @click=${(e: Event) => {
              if (!active(e)) return;
              const ta = (
                e.currentTarget as HTMLElement
              ).parentElement?.parentElement?.querySelector<HTMLTextAreaElement>(".edit-input");
              if (ta) this.commitEdit(t, ta.value);
            }}
          >
            send
          </button>
        </div>
      </div>
    `;
  }

  private editablePair(): { userIdx: number; assistantIdx: number } | null {
    if (this.sending) return null;
    const last = this.turns.length - 1;
    if (last < 1) return null;
    const a = this.turns[last];
    const u = this.turns[last - 1];
    if (!a || !u) return null;
    if (a.role !== MessageRole.ASSISTANT || u.role !== MessageRole.USER) return null;
    if (a.streaming) return null;
    if (a.id.startsWith("local-") || u.id.startsWith("local-")) return null;
    return { userIdx: last - 1, assistantIdx: last };
  }

  private beginEdit(turn: Turn) {
    this.editingTurn = turn;
    void this.updateComplete.then(() => {
      if (this.editingTurn === turn) this.renderRoot.querySelector("textarea")?.focus();
    });
  }

  private cancelEdit(restoreFocus = false) {
    const turn = this.editingTurn;
    this.editingTurn = undefined;
    if (restoreFocus && turn)
      void this.updateComplete.then(() => {
        if (this.canEdit(turn))
          this.renderRoot
            .querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')
            ?.focus();
      });
  }

  private commitEdit(turn: Turn, newText: string) {
    // Account for textarea line endings and the existing trimmed resend payload.
    const normalize = (value: string) => value.trim().replace(/\r\n?/g, "\n");
    const text = normalize(newText);
    const unchanged = !text || text === normalize(turn.content);
    this.cancelEdit(unchanged);
    if (!unchanged)
      this.fire("gc:edit-turn", {
        text,
        replaceFromMessageId: turn.id,
        sliceAt: this.turns.length - 2,
      });
  }

  private copyTurn(e: Event, t: Turn) {
    e.stopPropagation();
    void copyText(e.currentTarget as HTMLElement, t.content, "Message copied");
  }

  private fire<T>(name: string, detail: T) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }));
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: flex;
      flex: 1;
      min-inline-size: 0;
      min-height: 0;
    }
    .messages {
      flex: 1;
      min-height: 0;
      overflow-y: auto;
      padding: var(--space-6, 1.5rem) var(--space-7, 2rem) var(--space-4, 1rem);
    }
    .messages-inner {
      max-width: var(--content-max-width, 52rem);
      margin: 0 auto;
    }
    :host([unfocused]) .messages-inner {
      max-width: none;
    }

    /* ── Turns ───────────────────────────────────────────────────── */
    cw-chat-turn {
      margin-bottom: var(--space-7, 2rem);
    }
    cw-chat-turn:last-child {
      margin-bottom: var(--space-2, 0.5rem);
    }
    .turn-action {
      padding: 2px 8px;
      cursor: pointer;
    }
    .turn-action:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }
    .body.edit {
      display: flex;
      flex-direction: column;
      gap: var(--space-2, 0.5rem);
    }
    .edit-input {
      width: 100%;
      resize: none;
      padding: var(--space-2, 0.5rem);
    }
    .edit-input:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }
    .edit-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      justify-content: flex-end;
    }
    /* Focus */
    :focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
    button:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -1px;
    }
  `;
}

// Re-export MessageRole so the parent can use it without a separate import.
export { MessageRole };

declare global {
  interface HTMLElementTagNameMap {
    "cw-message-list": GcMessageList;
  }
}
