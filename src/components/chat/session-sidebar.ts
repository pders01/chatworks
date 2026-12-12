/**
 * Use `cw-session-sidebar` to display sessions and request changes from the parent view.
 *
 * @module session-sidebar
 */
import { LitElement, html, css, nothing } from "lit";
import { live } from "lit/directives/live.js";
import { repeat } from "lit/directives/repeat.js";
import { customElement, property, state } from "lit/decorators.js";
import { consume } from "@lit/context";
import { chatHostContext, type ChatHost, type ChatSession } from "../../host.js";
import "../../lib/events.js";
import { messageOf } from "../../lib/chat-types.js";
import { browserStyles } from "../../styles.js";

/** Only display data is needed. IDs must be unique within the current list. */
export type SessionSummary = Pick<ChatSession, "id" | "title" | "messageCount" | "pinned">;

/** Optional writes, independent of listing, reading and sending messages. */
export type SessionMutations = Partial<Pick<ChatHost, "renameSession" | "pinSession">>;

export type SessionAction = "new" | "rename" | "pin" | "delete";

/** Optional sidebar wording. Omitted or blank values keep the built-in labels. */
export interface SessionSidebarLabels {
  /** Visible heading and accessible name of the list. */
  heading?: string;
  /** Search field name, without the trailing ellipsis added to the placeholder. */
  filter?: string;
  /** Shown when the supplied list is empty. */
  empty?: string;
  /** Shown when no supplied title matches the filter. */
  noMatches?: string;
  new?: string;
  rename?: string;
  pin?: string;
  unpin?: string;
  delete?: string;
  confirmDelete?: string;
  /** Full count phrase after the title in the accessible name. The visible count stays numeric. */
  messageCount?: (count: number) => string;
}

/**
 * Render caller-supplied sessions. Handle `gc:select-session` and set
 * `selected` to acknowledge navigation. New and delete emit requests;
 * pin and rename call the supplied mutations and emit `gc:sessions-changed`
 * on success or `gc:error` on failure. The caller refreshes the list.
 */
@customElement("cw-session-sidebar")
export class GcSessionSidebar<S extends SessionSummary = ChatSession> extends LitElement {
  @consume({ context: chatHostContext, subscribe: true })
  @state()
  private chatHost?: ChatHost;

  /** Undefined inherits context. Null disables both writes. A supplied object replaces context. */
  @property({ attribute: false }) mutations?: SessionMutations | null;

  /** Omit to show all available actions. Use [] for just navigation and filtering. */
  @property({ attribute: false }) actions?: readonly SessionAction[];

  /** Replace the object to change terminology without resetting the list or filter. */
  @property({ attribute: false }) labels?: SessionSidebarLabels;

  @property({ type: Array }) sessions: S[] = [];
  @property({ type: String }) selected = "";
  @property({ type: String }) repoId = "";

  @state() private editingSessionId = "";
  @state() private sessionFilter = "";
  @state() private confirmingDeleteSession = "";
  private confirmResetTimer: ReturnType<typeof setTimeout> | null = null;

  private scope = 0;
  private get client() {
    return this.mutations === undefined ? this.chatHost : this.mutations;
  }

  private allows(action: SessionAction) {
    if (this.actions && !this.actions.includes(action)) return false;
    if (action === "rename") return !!this.client?.renameSession;
    if (action === "pin") return !!this.client?.pinSession;
    return true;
  }

  private resetInteraction() {
    this.editingSessionId = "";
    this.confirmingDeleteSession = "";
    if (this.confirmResetTimer) clearTimeout(this.confirmResetTimer);
    this.confirmResetTimer = null;
  }

  override willUpdate(changed: Map<string, unknown>) {
    if (
      changed.has("repoId") ||
      changed.has("mutations") ||
      (changed.has("chatHost") && this.mutations === undefined)
    ) {
      this.scope++;
      this.resetInteraction();
    }
    if (changed.has("repoId")) this.sessionFilter = "";
    if (changed.has("sessions") || changed.has("actions")) {
      if (!this.allows("rename") || !this.sessions.some((s) => s.id === this.editingSessionId))
        this.editingSessionId = "";
      if (
        !this.allows("delete") ||
        !this.sessions.some((s) => s.id === this.confirmingDeleteSession)
      )
        this.confirmingDeleteSession = "";
    }
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.scope++;
    this.requestUpdate();
    this.chatHost = undefined;
    this.resetInteraction();
  }

  private fire<T>(name: string, detail: T) {
    this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail }));
  }

  private async startRename(sessionId: string) {
    this.editingSessionId = sessionId;
    await this.updateComplete;
    if (this.editingSessionId !== sessionId || !this.isConnected) return;
    const input = this.renderRoot.querySelector<HTMLInputElement>(".rename-input");
    input?.focus();
    input?.select();
  }

  private async mutate(sessionId: string, write: () => Promise<unknown>) {
    const { scope, repoId, client } = this;
    const current = () =>
      this.isConnected &&
      this.scope === scope &&
      this.client === client &&
      this.repoId === repoId &&
      this.sessions.some((s) => s.id === sessionId);
    try {
      await write();
      if (current()) this.fire("gc:sessions-changed", {});
    } catch (error) {
      if (current()) this.fire("gc:error", { message: messageOf(error) });
    }
  }

  /** Pinned sessions float to the top; within each group the server's
   * supplied order is preserved (most recent first). Uses Array.sort
   * which is stable in every modern JS engine, so equally-ranked
   * sessions don't shuffle between renders. */
  private sortedSessions(): S[] {
    return [...this.sessions].sort((a, b) => {
      if (a.pinned === b.pinned) return 0;
      return a.pinned ? -1 : 1;
    });
  }

  private deleteSession(sessionId: string) {
    if (this.confirmingDeleteSession !== sessionId) {
      this.confirmingDeleteSession = sessionId;
      if (this.confirmResetTimer) clearTimeout(this.confirmResetTimer);
      this.confirmResetTimer = setTimeout(() => {
        this.confirmingDeleteSession = "";
        this.confirmResetTimer = null;
      }, 3000);
      return;
    }
    if (this.confirmResetTimer) {
      clearTimeout(this.confirmResetTimer);
      this.confirmResetTimer = null;
    }
    this.confirmingDeleteSession = "";
    this.fire("gc:delete-session", { sessionId });
  }

  override render() {
    const { repoId, client, scope, sessions, sessionFilter } = this;
    // A filter or action can disappear and return with the same data but new controls.
    const current = (event: Event) =>
      this.isConnected &&
      this.renderRoot.contains(event.currentTarget as Node) &&
      repoId === this.repoId &&
      scope === this.scope &&
      client === this.client;
    const newLabel = this.labels?.new?.trim() || "New chat";
    const filterLabel = this.labels?.filter?.trim() || "Filter sessions";
    const filter = this.sessionFilter.toLowerCase();
    const visible = this.sortedSessions().filter(
      (s) => !filter || s.title.toLowerCase().includes(filter),
    );
    return html`
      ${this.allows("new")
        ? html`<button
            class="new"
            part="new"
            @click=${(event: Event) => {
              if (current(event) && this.allows("new")) this.fire("gc:new-chat", {});
            }}
          >
            <span class="plus" part="plus" aria-hidden="true">+</span> ${newLabel}
          </button>`
        : nothing}
      <input
        class="session-filter"
        part="session-filter"
        type="search"
        placeholder="${filterLabel}…"
        .value=${live(this.sessionFilter)}
        @input=${(e: Event) => {
          if (!current(e)) return;
          this.resetInteraction();
          this.sessionFilter = (e.target as HTMLInputElement).value;
        }}
        aria-label=${filterLabel}
      />
      <div class="sidebar-label" part="sidebar-label" id="sessions-label">
        ${this.labels?.heading?.trim() || "Sessions"}
      </div>
      <ul class="sessions" part="sessions" role="list" aria-labelledby="sessions-label">
        ${visible.length
          ? repeat(
              visible,
              (s) => s.id,
              (s) =>
                this.renderSession(
                  s,
                  (event) =>
                    current(event) &&
                    sessions === this.sessions &&
                    sessionFilter === this.sessionFilter,
                ),
            )
          : html`<li class="sidebar-empty" part="sidebar-empty">
              ${sessions.length
                ? this.labels?.noMatches?.trim() || "No matching sessions"
                : this.labels?.empty?.trim() || "No sessions yet"}
            </li>`}
      </ul>
    `;
  }

  private renderSession(session: S, current: (event: Event) => boolean) {
    const { id, title, pinned, messageCount } = session;
    const selected = id === this.selected;
    const confirming = this.confirmingDeleteSession === id;
    const { labels } = this;
    const countLabel =
      labels?.messageCount?.(messageCount)?.trim() ||
      `${messageCount} ${messageCount === 1 ? "message" : "messages"}`;
    const pinLabel = (pinned ? labels?.unpin : labels?.pin)?.trim();
    const deleteLabel = (confirming ? labels?.confirmDelete : labels?.delete)?.trim();
    const canRename = this.allows("rename");
    const start = (event: Event) => {
      if (current(event) && this.allows("rename")) void this.startRename(id);
    };
    const finish = (event: Event, save: boolean, restoreFocus: boolean) => {
      if (!current(event) || this.editingSessionId !== id) return;
      const input = event.currentTarget as HTMLInputElement;
      this.editingSessionId = "";
      const row = input.closest("li");
      if (restoreFocus)
        void this.updateComplete.then(() =>
          row?.querySelector<HTMLButtonElement>(".sess")?.focus(),
        );
      const value = input.value.trim();
      const client = this.client;
      if (save && value && value !== title && this.allows("rename") && client?.renameSession)
        void this.mutate(id, () => client.renameSession!({ sessionId: id, title: value }));
    };
    return html`<li>
      <div class="sess-row" part="sess-row">
        ${this.editingSessionId === id && canRename
          ? html`<input
              class="rename-input"
              part="rename-input"
              data-id=${id}
              aria-label=${labels?.rename?.trim() || "Rename session"}
              .value=${title}
              @keydown=${(e: KeyboardEvent) => {
                if (e.isComposing || (e.key === "Enter" && e.keyCode === 229)) return;
                if (e.key !== "Escape" && e.key !== "Enter") return;
                e.preventDefault();
                e.stopPropagation();
                finish(e, e.key === "Enter", true);
              }}
              @blur=${(e: Event) => finish(e, true, false)}
            />`
          : html`<button
              class="sess ${selected ? "selected" : ""}"
              part="sess ${selected ? "selected" : ""}"
              @click=${(event: Event) => {
                if (current(event)) this.fire("gc:select-session", { sessionId: id });
              }}
              @dblclick=${start}
              @keydown=${(e: KeyboardEvent) => {
                if (e.key === "F2" && canRename) {
                  e.preventDefault();
                  start(e);
                }
              }}
              title=${canRename ? "Double-click or F2 to rename" : nothing}
              aria-label="${title} ${countLabel}"
              aria-current=${selected ? "true" : "false"}
            >
              <span class="sess-title" part="sess-title">${title}</span>
              <span class="sess-meta" part="sess-meta">${messageCount}</span>
            </button>`}
        ${this.allows("pin")
          ? html`<button
              class="sess-pin ${pinned ? "pinned" : ""}"
              part="sess-pin ${pinned ? "pinned" : ""}"
              @click=${(e: Event) => {
                e.stopPropagation();
                const client = this.client;
                if (current(e) && this.allows("pin") && client?.pinSession)
                  void this.mutate(id, () =>
                    client.pinSession!({ sessionId: id, pinned: !pinned }),
                  );
              }}
              aria-label=${pinLabel || (pinned ? "Unpin session" : "Pin session")}
              title=${pinLabel || (pinned ? "Unpin" : "Pin")}
            >
              ${pinned ? "★" : "☆"}
            </button>`
          : nothing}
        ${this.allows("delete")
          ? html`<button
              class="sess-delete ${confirming ? "confirming" : ""}"
              part="sess-delete ${confirming ? "confirming" : ""}"
              @click=${(e: Event) => {
                e.stopPropagation();
                if (current(e) && this.allows("delete")) this.deleteSession(id);
              }}
              aria-label=${deleteLabel ||
              (confirming ? "Click again to confirm delete" : "Delete session")}
              title=${deleteLabel || (confirming ? "Click again to confirm" : "Delete")}
            >
              ${confirming ? "?" : "×"}
            </button>`
          : nothing}
      </div>
    </li>`;
  }

  /**
   * Clear a nonempty title filter, cancelling any rename or delete confirmation
   * as typing in the field would. Does not select a session or request focus.
   */
  clearFilter(): void {
    if (!this.sessionFilter) return;
    this.resetInteraction();
    this.sessionFilter = "";
  }

  /** Focus New chat, or the filter when the action is omitted. */
  focusNew() {
    const target = this.renderRoot.querySelector<HTMLElement>(".new, .session-filter");
    target?.focus();
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
    }
    .new,
    .sidebar-label,
    .sidebar-empty {
      overflow-wrap: anywhere;
    }
    .new {
      margin: var(--space-4, 1rem) var(--space-4, 1rem) var(--space-3, 0.75rem);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      text-align: left;
      display: flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
    }
    .session-filter:first-child {
      margin-top: var(--space-4, 1rem);
    }
    .session-filter {
      margin: 0 var(--space-4, 1rem) var(--space-3, 0.75rem);
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      width: calc(100% - 2rem);
      box-sizing: border-box;
    }
    .sidebar-label {
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem);
      color: var(--_cw-muted);
      font-size: 0.875em;
      font-weight: 600;
    }
    .sessions {
      list-style: none;
      padding: 0 var(--space-2, 0.5rem) var(--space-2, 0.5rem);
      margin: 0;
      overflow-y: auto;
      flex: 1;
      min-height: 0;
    }
    .sessions li {
      margin: 0;
    }
    .sess {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      width: 100%;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      border: 1px solid transparent;
      color: inherit;
      background: transparent;
      text-align: left;
      cursor: pointer;
    }
    .sess:hover {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
    .sess.selected {
      border-inline-start-color: currentColor;
      font-weight: 600;
      background: color-mix(in srgb, currentColor 10%, transparent);
    }
    .sess-row {
      display: flex;
      align-items: center;
    }
    .sess-row .sess {
      flex: 1;
      min-width: 0;
    }
    .sess-delete {
      flex-shrink: 0;
      width: 2.25rem;
      height: 2.25rem;
      border-color: transparent;
      color: inherit;
      background: transparent;
      cursor: pointer;
    }
    .sess-delete:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -2px;
    }
    .rename-input {
      min-inline-size: 0;
      flex: 1;
      padding: 0.1rem 0.3rem;
    }
    .sess-title {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      flex: 1;
    }
    .sess-meta {
      flex-shrink: 0;
      color: var(--_cw-muted);
      font-size: 0.875em;
    }
    .sess.selected .sess-meta {
      color: inherit;
    }
    .sidebar-empty {
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem);
      color: var(--_cw-muted);
    }
    .sess-pin {
      flex-shrink: 0;
      width: 2.25rem;
      height: 2.25rem;
      padding: 0;
      border-color: transparent;
      color: inherit;
      background: transparent;
      cursor: pointer;
      text-align: center;
    }
    .sess-pin:hover,
    .sess-delete:hover {
      background: color-mix(in srgb, currentColor 8%, transparent);
    }
    /* Focus */
    :focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 2px;
    }
    button:focus-visible,
    .sess:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: -1px;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-session-sidebar": GcSessionSidebar;
  }
}
