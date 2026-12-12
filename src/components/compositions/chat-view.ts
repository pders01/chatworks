/**
 * Use `cw-chat-view` for a conversation with sessions and streaming replies. Provide chat and configuration hosts through Lit context.
 *
 * @module chat-view
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { consume } from "@lit/context";
import { classMap } from "lit/directives/class-map.js";
import {
  chatHostContext,
  llmConfigHostContext,
  repoHostContext,
  type ChatHost,
  type LlmConfigHost,
  type RepoHost,
} from "../../host.js";
import {
  readFocus,
  writeFocus,
  cycleFocus,
  focusButtonLabel,
  focusGlyph,
  focusNextLabel,
  type FocusMode,
} from "../../lib/focus.js";
import {
  isProviderAvailable,
  isLocalhostURL,
  hostOf,
  findModelPricing,
  estimateTokensFromChars,
  estimateCostUsd,
} from "../../lib/catalog.js";
import {
  type Turn,
  type ClientAttachment,
  type ViewState,
  MessageRole,
  estimateCost,
  fmtNum,
  messageOf,
  turnFromMessage,
} from "../../lib/chat-types.js";
import { applyMessageChunk } from "../../lib/chunk.js";
import "../primitives/loading-indicator.js";
import "./chat-dashboard.js";
import "../chat/session-sidebar.js";
import "../chat/message-list.js";
import "../chat/composer.js";
import { ConversationDrafts } from "./conversation-drafts.js";
import type { ComposerDraft, GcComposer } from "../chat/composer.js";
import type { GcMessageList } from "../chat/message-list.js";
import type { GcSessionSidebar } from "../chat/session-sidebar.js";
import { toast } from "../../lib/notify.js";
import { browserStyles } from "../../styles.js";

// The markdown renderer pulls in `marked` and the host-configurable code
// pipeline. Loading it eagerly would
// balloon the cold-start bundle for users who haven't sent a chat turn
// yet, so we lazy-import the module the first time it's needed. The
// same module instance is cached across calls via this memoized promise.
let markdownModule: Promise<typeof import("../../lib/markdown.js")> | null = null;
function loadMarkdown() {
  if (!markdownModule) {
    markdownModule = import("../../lib/markdown.js");
  }
  return markdownModule;
}

// Route metadata for pre-send consent + cost estimation. Computed from
// live config/profiles/catalog on each send; gated by isLocal so local
// endpoints skip confirmation altogether.
interface RouteInfo {
  model: string;
  baseUrl: string;
  backend: string;
  profileId: string;
  profileName: string;
  destinationHost: string;
  isLocal: boolean;
  sessionCap: number;
}

interface Submission {
  text: string;
  attachments: ClientAttachment[];
  draft?: ComposerDraft;
  replaceFromMessageId?: string;
  sliceAt?: number;
}

interface PendingSend {
  submission: Submission;
  current: () => boolean;
  route: RouteInfo;
  inputTokensEstimate: number;
  costEstimateUsd: number;
  overCap: boolean;
}

function routeKey(r: RouteInfo): string {
  return JSON.stringify([r.backend, r.baseUrl, r.model, r.profileId]);
}

@customElement("cw-chat-view")
export class GcChatView extends LitElement {
  @consume({ context: repoHostContext, subscribe: true })
  private repoHost?: RepoHost;
  @consume({ context: chatHostContext, subscribe: true })
  @state()
  private chatHost?: ChatHost;
  @consume({ context: llmConfigHostContext, subscribe: true })
  @state()
  private llmConfigHost?: LlmConfigHost;
  private modelRequest = 0;
  private commandRequest = 0;

  @property({ type: String }) repoId = "";
  @property({ type: String }) branch = "";
  @property({ type: String }) initialSessionId = "";
  @property({ attribute: false }) pendingPrefill: { text: string; nonce: number } | null = null;
  @property({ attribute: false }) pendingFileMention: { path: string; nonce: number } | null = null;
  @property({ type: Number }) newChatNonce = 0;
  @property({ type: Number }) focusNonce = 0;
  /** Name of the LlmConfigHost.getConfig() entry that holds the per-
   * session USD spend cap. Empty string (default) disables the
   * lookup and uses the default $1 estimate threshold instead.
   * Existing consumers can pass their historical config key at the
   * call site without coupling that key to this component. */
  @property({ type: String }) sessionMaxCostKey = "";

  // Composer placeholder. Empty string keeps the composer's canonical
  // default ("ask about the repo — …"); non-repo consumers can pass a
  // product-appropriate prompt without forking the composer.
  @property({ type: String, attribute: "composer-placeholder" })
  composerPlaceholder = "";

  @state() private state: ViewState = { phase: "loading" };
  @state() private turns: Turn[] = [];
  @state() private sending = false;
  @state() private error = "";
  private abortController: AbortController | null = null;
  @state() private connection = 0;
  @state() private history: "loading" | "ready" | "failed" = "ready";
  private owner?: { host: ChatHost; repoId: string };
  private listRequest = 0;
  private conversation = 0;
  private drafts = new ConversationDrafts();
  @state() private draftWarning = "";
  private sendRequest = 0;
  private announcementTimer?: ReturnType<typeof setTimeout>;
  @state() private focusMode: FocusMode = readFocus();
  @state() private drawerOpen = false;
  private drawerObserver?: ResizeObserver;
  @state() private sessionTokensIn = 0;
  @state() private sessionTokensOut = 0;
  // Cumulative USD spend for the current session. Updated on each
  // turn's done event from the reported token counts × active pricing.
  // Resets on new-session. Used by the pre-send cap check.
  private readonly sessionCosts = new Map<string, number>();
  @state() private sessionCostUsd = 0;

  // Active-model indicator. Shown above the composer as a persistent
  // reminder of what the next turn will hit. Refreshed on mount and
  // after every slash-action (/model, /profile).
  @state() private activeModel = "";
  @state() private activeProfileName = "";
  // Pricing for the active model, used to render a live cost estimate
  // in the indicator as the user types. Null when the model isn't in
  // the catalog or pricing isn't known; indicator falls back to
  // showing tokens only in that case.
  @state() private activeModelPricing: import("../../lib/catalog.js").ModelPricing | null = null;
  @state() private activeRouteIsLocal = true;
  @state() private composerTextLength = 0;
  @state() private composerAttachmentBytes = 0;

  // Pre-send confirmation state. Set when the user invokes send() on
  // a remote paid route that hasn't been confirmed yet in this session;
  // rendered as an inline confirmation card above the composer. The
  // consent key caches "this route is OK" so subsequent turns through
  // the same (model, baseUrl, profile) combo skip the prompt — changing
  // any of those re-triggers confirmation.
  @state() private pendingSend: PendingSend | null = null;
  private confirmedRouteKey: string | null = null;

  private _lastPrefillNonce = 0;
  private _lastFileMentionNonce = 0;
  private _lastNewChatNonce = 0;
  private _lastFocusNonce = 0;

  private toggleFocus = () => {
    this.focusMode = cycleFocus(this.focusMode);
    writeFocus(this.focusMode);
    // See repo-browser.onToggleFocus — bubble up so gc-app bumps
    // focusNonce and other tabs don't render with stale focusMode.
    this.dispatchEvent(
      new CustomEvent("gc:focus-changed", {
        bubbles: true,
        composed: true,
        detail: {},
      }),
    );
  };

  override willUpdate(changed: Map<string, unknown>) {
    if (
      changed.has("llmConfigHost") ||
      changed.has("sessionMaxCostKey") ||
      changed.has("connection")
    ) {
      this.sendRequest++;
      this.commandRequest++;
      this.pendingSend = null;
      this.confirmedRouteKey = null;
      this.activeProfileName = "";
      this.activeModel = "";
      this.activeModelPricing = null;
      this.activeRouteIsLocal = true;
      if (this.isConnected) void this.loadActiveModel();
    }
    if (
      this.isConnected &&
      (changed.has("connection") || changed.has("repoId") || changed.has("chatHost"))
    ) {
      this.owner = this.chatHost ? { host: this.chatHost, repoId: this.repoId } : undefined;
      this.clearDrafts();
      this.sessionCosts.clear();
      this.resetConversation();
      this.state = this.owner
        ? { phase: "loading" }
        : { phase: "error", message: "Provide a chat host to load sessions." };
    }
  }

  override updated(changed: Map<string, unknown>) {
    if (!this.isConnected) return;
    if (changed.has("connection") || changed.has("repoId") || changed.has("chatHost")) {
      void this.loadSessions();
    } else if (
      changed.has("initialSessionId") &&
      this.initialSessionId &&
      this.state.phase === "ready" &&
      this.initialSessionId !== this.state.selected
    ) {
      void this.selectSession(this.initialSessionId);
    }
    if (this.state.phase !== "ready") return;
    if (this.pendingPrefill && this.pendingPrefill.nonce !== this._lastPrefillNonce) {
      this._lastPrefillNonce = this.pendingPrefill.nonce;
      const text = this.pendingPrefill.text;
      this.newChat();
      this.restoreDraft({ text, attachments: [] });
      const current = this.conversationGuard();
      requestAnimationFrame(() => {
        if (!current()) return;
        this.getComposer()?.focusInput();
      });
    }
    if (this.pendingFileMention && this.pendingFileMention.nonce !== this._lastFileMentionNonce) {
      this._lastFileMentionNonce = this.pendingFileMention.nonce;
      this.getComposer()?.insertFileMention(this.pendingFileMention.path);
    }
    if (this.newChatNonce > 0 && this.newChatNonce !== this._lastNewChatNonce) {
      this._lastNewChatNonce = this.newChatNonce;
      this.newChat();
    }
    if (this.focusNonce > 0 && this.focusNonce !== this._lastFocusNonce) {
      this._lastFocusNonce = this.focusNonce;
      this.focusMode = readFocus();
    }
  }

  override connectedCallback() {
    super.connectedCallback();
    this.connection++;
    this.addEventListener("keydown", this.onKeydownLocal);
  }

  private async loadActiveModel() {
    const host = this.llmConfigHost;
    const request = ++this.modelRequest;
    const current = () =>
      this.isConnected && host === this.llmConfigHost && request === this.modelRequest;
    const route = await this.resolveRoute();
    if (!current()) return;
    this.activeProfileName = route.profileName;
    this.activeModel = route.model;
    this.activeRouteIsLocal = route.isLocal;
    this.activeModelPricing = null;
    const pricing = await this.priceFor(route.model);
    if (current()) this.activeModelPricing = pricing;
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.owner = undefined;
    this.chatHost = undefined;
    this.llmConfigHost = undefined;
    this.commandRequest++;
    this.modelRequest++;
    this.clearDrafts();
    this.sessionCosts.clear();
    this.resetConversation();
    this.removeEventListener("keydown", this.onKeydownLocal);
  }

  private onKeydownLocal = (e: KeyboardEvent) => {
    // "/" focuses the composer when not already in an input.
    const origin = e.composedPath()[0];
    const inInput =
      origin instanceof HTMLTextAreaElement ||
      origin instanceof HTMLInputElement ||
      e.target instanceof HTMLTextAreaElement ||
      e.target instanceof HTMLInputElement;
    if (!this.drawerOpen && e.key === "/" && !e.metaKey && !e.ctrlKey && !inInput) {
      e.preventDefault();
      this.getComposer()?.focusInput();
      return;
    }
  };

  private getComposer(): GcComposer | null {
    return this.renderRoot.querySelector<GcComposer>("cw-composer");
  }
  private getMessageList(): GcMessageList | null {
    return this.renderRoot.querySelector<GcMessageList>("cw-message-list");
  }
  private getSidebar(): GcSessionSidebar | null {
    return this.renderRoot.querySelector<GcSessionSidebar>("cw-session-sidebar");
  }

  // Properties can change before Lit renders. Check the owner as well as the
  // generation, including when a user leaves and reopens the same session.
  private owns(owner = this.owner) {
    return (
      !!owner &&
      this.isConnected &&
      owner === this.owner &&
      owner.host === this.chatHost &&
      owner.repoId === this.repoId
    );
  }

  private conversationGuard() {
    const { owner, conversation } = this;
    return () => this.owns(owner) && conversation === this.conversation;
  }

  private resetConversation() {
    this.conversation++;
    this.sendRequest++;
    const active = this.abortController;
    this.abortController = null;
    active?.abort();
    this.sending = false;
    this.history = "ready";
    this.pendingSend = null;
    this.confirmedRouteKey = null;
    this.turns = [];
    this.error = "";
    this.closeDrawer();
    this.sessionTokensIn = this.sessionTokensOut = this.sessionCostUsd = 0;
    clearTimeout(this.announcementTimer);
    this.announcement = "";
  }

  private async loadSessions() {
    const owner = this.owner;
    if (!owner || !this.owns(owner)) return;
    const request = ++this.listRequest;
    const current = () => this.owns(owner) && request === this.listRequest;
    try {
      const { sessions } = await owner.host.listSessions({ repoId: owner.repoId });
      if (!current()) return;
      this.state = { phase: "ready", sessions, selected: null };
      if (this.initialSessionId) void this.selectSession(this.initialSessionId);
    } catch (e) {
      if (current()) this.state = { phase: "error", message: messageOf(e) };
    }
  }

  private async refreshSessions() {
    const owner = this.owner;
    if (!owner || !this.owns(owner) || this.state.phase !== "ready") return;
    const request = ++this.listRequest;
    const current = () => this.owns(owner) && request === this.listRequest;
    try {
      const { sessions } = await owner.host.listSessions({ repoId: owner.repoId });
      if (current()) this.state = { ...this.state, sessions };
    } catch (e) {
      if (current()) this.error = messageOf(e);
    }
  }

  private async selectSession(sessionId: string) {
    if (!this.chatHost || !this.owns() || this.state.phase !== "ready") return;
    const selected = this.state.selected === sessionId ? null : sessionId;
    this.switchConversation(selected);
    if (!selected) {
      this.dispatchNav({ sessionId: undefined });
      return;
    }
    this.sessionCostUsd = this.sessionCosts.get(sessionId) ?? 0;
    await this.loadHistory(sessionId);
  }

  private async loadHistory(sessionId: string) {
    if (
      !this.owns() ||
      !this.chatHost ||
      this.state.phase !== "ready" ||
      this.state.selected !== sessionId ||
      this.history === "loading"
    )
      return;
    const current = this.conversationGuard();
    this.history = "loading";
    this.error = "";
    try {
      const { session, messages } = await this.chatHost.getSession({ sessionId });
      if (!current()) return;
      if (
        (session && session.id !== sessionId) ||
        messages.some((m) => m.sessionId && m.sessionId !== sessionId)
      )
        throw new Error("Unexpected conversation returned by chat host");
      this.turns = messages.map(turnFromMessage);
      this.history = "ready";
      for (const m of messages) {
        this.sessionTokensIn += Number(m.tokenCountIn) || 0;
        this.sessionTokensOut += Number(m.tokenCountOut) || 0;
      }
      void this.renderHistoricalMarkdown();
      void this.updateComplete.then(() => {
        if (!current()) return;
        const list = this.getMessageList();
        list?.pinToBottom();
        list?.scrollToBottom();
      });
      this.dispatchNav({ sessionId });
    } catch (e) {
      if (current()) {
        this.history = "failed";
        this.error = messageOf(e);
      }
    }
  }

  private dispatchNav(detail: Record<string, string | undefined>) {
    this.dispatchEvent(new CustomEvent("gc:nav", { bubbles: true, composed: true, detail }));
  }

  private async renderHistoricalMarkdown(turns = this.turns) {
    const targets = turns.filter(
      (t) => t.role === MessageRole.ASSISTANT && !t.html && !t.streaming,
    );
    if (!targets.length) return;
    const current = this.conversationGuard();
    const diffResolver = this.diffResolver();
    try {
      const { renderMarkdown } = await loadMarkdown();
      if (!current()) return;
      await Promise.all(
        targets.map(async ({ id, content }) => {
          const rendered = await renderMarkdown(content, diffResolver);
          if (!current()) return;
          this.turns = this.turns.map((t) =>
            t.id === id && t.content === content && !t.streaming ? { ...t, html: rendered } : t,
          );
        }),
      );
    } catch {
      // The plain-text turn is already visible if rendering is unavailable.
    }
  }

  private diffResolver() {
    const repoId = this.repoId;
    const repoHost = this.repoHost;
    const current = this.conversationGuard();
    if (!repoId || !repoHost) return undefined;
    return async (ref: { from: string; to: string; path: string }) => {
      try {
        if (!current() || repoHost !== this.repoHost) return "";
        const resp = await repoHost.getDiff({
          repoId,
          fromRef: ref.from,
          toRef: ref.to,
          path: ref.path,
        });
        if (resp.empty) {
          return `(no changes to ${ref.path})`;
        }
        return resp.unifiedDiff;
      } catch {
        return "";
      }
    };
  }

  private exportSession() {
    if (this.turns.length === 0) return;
    const lines: string[] = [];
    for (const t of this.turns) {
      const role = t.role === MessageRole.USER ? "**You**" : `**Assistant** (${t.model || "?"})`;
      lines.push(`${role}\n\n${t.content}\n\n---\n`);
    }
    const md = lines.join("\n");
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-export-${new Date().toISOString().slice(0, 10)}.md`;
    a.click();
    URL.revokeObjectURL(url);
  }

  private async handleDeleteSession(sessionId: string) {
    const owner = this.owner;
    if (!owner || !this.owns(owner)) return;
    try {
      await owner.host.deleteSession({ sessionId });
      if (!this.owns(owner)) return;
      this.sessionCosts.delete(sessionId);
      this.drafts.take(sessionId);
      if (this.state.phase === "ready" && this.state.selected === sessionId)
        this.switchConversation(null, true);
      void this.refreshSessions();
    } catch (err) {
      if (this.owns(owner)) this.error = messageOf(err);
    }
  }

  private toggleDrawer() {
    if (this.drawerOpen) return this.closeDrawer();
    const button = this.renderRoot.querySelector<HTMLButtonElement>(".drawer-toggle");
    if (!button || !button.getClientRects().length) return;
    this.drawerOpen = true;
    // Observe the actual CSS switch, not the document viewport. An embedded
    // chat can become wide while the session selector is still open.
    this.drawerObserver = new ResizeObserver(() => {
      if (!button.getClientRects().length) this.closeDrawer();
    });
    this.drawerObserver.observe(button);
    void this.updateComplete.then(() => {
      if (this.drawerOpen) this.getSidebar()?.focusNew();
    });
  }

  private closeDrawer() {
    if (!this.drawerOpen) return;
    this.drawerOpen = false;
    this.drawerObserver?.disconnect();
    this.drawerObserver = undefined;
    this.renderRoot
      .querySelector<HTMLButtonElement>(".drawer-toggle")
      ?.focus({ preventScroll: true });
  }

  private clearDrafts() {
    this.drafts = new ConversationDrafts();
    this.restoreDraft();
  }

  private restoreDraft(draft?: ComposerDraft) {
    this.draftWarning = "";
    this.getComposer()?.restoreDraft(draft);
    this.composerTextLength = draft?.text.length ?? 0;
    this.composerAttachmentBytes = draft?.attachments.reduce((n, a) => n + a.size, 0) ?? 0;
  }

  private switchConversation(selected: string | null, deleted = false) {
    if (this.state.phase !== "ready") return;
    const previous = this.state.selected;
    const draft = this.getComposer()?.draft;
    const saved = this.drafts.take(selected);
    if (!deleted && draft && previous !== selected) this.drafts.save(previous, draft);
    this.resetConversation();
    this.state = { ...this.state, selected };
    this.restoreDraft(previous === selected ? draft : saved?.draft);
    if (saved?.filesExpired)
      this.draftWarning = "Draft file limit reached. Reattach files before sending.";
  }

  private newChat() {
    if (!this.owns()) return;
    this.switchConversation(null);
  }

  // Don't clear drafts or truncate history while a route lookup or consent
  // is outstanding. A confirmation approves one submission and one route.
  private async send(submission: Submission, approved?: PendingSend) {
    const { text, attachments, draft } = submission;
    if (
      (!text.trim() && !attachments.length) ||
      !this.owns() ||
      this.sending ||
      this.history !== "ready" ||
      this.state.phase !== "ready"
    )
      return;
    if (approved && (this.pendingSend !== approved || !approved.current())) {
      if (this.pendingSend === approved) this.pendingSend = null;
      return;
    }
    const request = ++this.sendRequest;
    const active = this.conversationGuard();
    const host = this.llmConfigHost;
    const key = this.sessionMaxCostKey;
    const current = () =>
      active() &&
      request === this.sendRequest &&
      host === this.llmConfigHost &&
      key === this.sessionMaxCostKey &&
      (!draft || this.getComposer()?.draft === draft);
    this.pendingSend = null;
    this.error = "";
    const route = await this.resolveRoute();
    if (!current()) return;
    const routeId = routeKey(route);
    if (approved && routeId !== routeKey(approved.route)) {
      this.error = "The destination changed. Review the route and submit again.";
      void this.loadActiveModel();
      return;
    }

    if (this.confirmedRouteKey !== routeId) this.confirmedRouteKey = null;
    let pricing = this.activeModel === route.model ? this.activeModelPricing : null;
    if (!route.isLocal) {
      const tokens = estimateTokensFromChars(
        text.length + attachments.reduce((n, a) => n + a.size, 0),
      );
      pricing = await this.priceFor(route.model);
      if (!current()) return;
      const turnCost = estimateCostUsd(tokens, tokens, pricing);
      const overCap = this.sessionCostUsd + turnCost > route.sessionCap;
      if (
        approved &&
        approved.costEstimateUsd === turnCost &&
        approved.overCap === overCap &&
        approved.route.sessionCap === route.sessionCap
      ) {
        if (!overCap && (route.baseUrl || route.backend === "anthropic"))
          this.confirmedRouteKey = routeId;
      } else if (overCap || this.confirmedRouteKey !== routeId || approved) {
        this.pendingSend = {
          submission,
          current,
          route,
          inputTokensEstimate: tokens,
          costEstimateUsd: turnCost,
          overCap,
        };
        return;
      }
    }
    void this.doSend(submission, pricing);
  }

  private async doSend(opts: Submission, pricing: typeof this.activeModelPricing): Promise<void> {
    if (!this.chatHost || this.state.phase !== "ready") return;
    const text = opts.text.trim();
    const attachments = opts.attachments;
    const sessionId = this.state.selected ?? "";
    const userTurn: Turn = {
      id: `local-${Date.now()}`,
      role: MessageRole.USER,
      content: text,
      attachments: attachments.length > 0 ? attachments : undefined,
    };
    const assistantTurn: Turn = {
      id: `local-${Date.now()}-a`,
      role: MessageRole.ASSISTANT,
      content: "",
      streaming: true,
    };
    if (opts.draft) this.restoreDraft();
    const previous = opts.sliceAt === undefined ? this.turns : this.turns.slice(0, opts.sliceAt);
    this.turns = [...previous, userTurn, assistantTurn];
    this.getMessageList()?.pinToBottom();
    this.getMessageList()?.scrollToBottom();
    this.sending = true;
    this.error = "";
    this.announce("Sending message");

    const ac = new AbortController();
    this.abortController = ac;
    const active = this.conversationGuard();
    const current = () => active() && this.abortController === ac;
    const offset = this.turns.length - 2;

    try {
      const stream = this.chatHost.sendMessage(
        {
          sessionId,
          repoId: this.repoId,
          text,
          replaceFromMessageId: opts.replaceFromMessageId ?? "",
          attachments: attachments.map((a) => ({
            id: "",
            mimeType: a.mimeType,
            filename: a.filename,
            size: BigInt(a.size),
            data: a.data,
          })),
        },
        { signal: ac.signal },
      );
      for await (const chunk of stream) {
        if (!current()) break;
        if (ac.signal.aborted) throw new Error("Response stopped");
        const { kind } = chunk;
        if ((kind.case === "started" || kind.case === "done") && kind.value.sessionId) {
          const id = kind.value.sessionId;
          if (this.state.selected && this.state.selected !== id)
            throw new Error("Reply belongs to another conversation");
          if (!this.state.selected) {
            this.state = { ...this.state, selected: id };
            this.dispatchNav({ sessionId: id });
            if (!current()) break;
            if (kind.case === "started") void this.refreshSessions();
          }
        }
        // Read the latest pair: disclosure actions can replace either turn
        // while the iterator is waiting for its next chunk.
        const pair = applyMessageChunk(
          { user: this.turns[offset], assistant: this.turns[offset + 1] },
          chunk,
        );
        this.turns = [...this.turns.slice(0, offset), pair.user, pair.assistant];
        this.getMessageList()?.scrollToBottom();
        if (kind.case === "cardHit") {
          this.announce(
            `Answer served from knowledge base cache, hit ${kind.value.hitCount} times`,
          );
          void this.renderHistoricalMarkdown([pair.assistant]);
        }
        if (kind.case === "done") {
          const tIn = pair.assistant.tokensIn ?? 0;
          const tOut = pair.assistant.tokensOut ?? 0;
          this.sessionTokensIn += tIn;
          this.sessionTokensOut += tOut;
          this.sessionCostUsd += estimateCostUsd(tIn, tOut, pricing);
          if (this.state.selected) this.sessionCosts.set(this.state.selected, this.sessionCostUsd);
          this.error = kind.value.error || "";
          void this.renderHistoricalMarkdown([pair.assistant]);
          if (!sessionId && kind.value.sessionId) void this.refreshSessions();
          break;
        }
      }
      if (current() && this.turns[offset + 1]?.streaming)
        throw new Error(
          ac.signal.aborted ? "Response stopped" : "Response ended before completion",
        );
    } catch (e) {
      if (current()) {
        this.error = messageOf(e);
        const assistant = this.turns[offset + 1];
        this.turns = [
          ...this.turns.slice(0, offset + 1),
          {
            ...assistant,
            streaming: false,
            error: this.error,
            content: assistant.content || `⚠ ${this.error}`,
          },
        ];
      }
    } finally {
      if (current()) {
        this.abortController = null;
        this.sending = false;
        if (this.error) {
          this.announce(`Error: ${this.error}`);
        } else {
          this.announce("Response complete");
        }
      }
    }
  }

  private stop() {
    this.abortController?.abort();
  }

  /** Resolve the (model, baseUrl, profile) the next turn will hit.
   * Profile-active routes take precedence; otherwise we use the raw
   * LLM_* overrides. Anthropic backend is marked non-local since the
   * protocol URL is hardcoded and remote. */
  private async resolveRoute(): Promise<RouteInfo> {
    try {
      if (!this.llmConfigHost) throw new Error("No configuration host");
      const [cfg, profs] = await Promise.all([
        this.llmConfigHost.getConfig({}),
        this.llmConfigHost.listProfiles({}),
      ]);
      const readConfig = (key: string) => cfg.entries?.find((e) => e.key === key)?.value ?? "";

      const activeId = profs.activeProfileId ?? "";
      const active = profs.profiles?.find((p) => p.id === activeId);

      const backend = active?.backend || readConfig("LLM_BACKEND") || "openai";
      const baseUrl = active?.baseUrl || readConfig("LLM_BASE_URL") || "";
      const model =
        active?.model ||
        readConfig("LLM_MODEL") ||
        (cfg.entries?.find((e) => e.key === "LLM_MODEL")?.defaultValue ?? "");

      const isLocal = backend !== "anthropic" && !!baseUrl && isLocalhostURL(baseUrl);
      const destinationHost =
        backend === "anthropic" ? "api.anthropic.com" : hostOf(baseUrl) || "(unset)";

      const capEntry = this.sessionMaxCostKey
        ? cfg.entries?.find((e) => e.key === this.sessionMaxCostKey)
        : undefined;
      const cap = Number(capEntry?.value || capEntry?.defaultValue);
      return {
        model,
        baseUrl,
        backend,
        profileId: active?.id ?? "",
        profileName: active?.name ?? "",
        destinationHost,
        isLocal,
        sessionCap: Number.isFinite(cap) && cap > 0 ? cap : 1,
      };
    } catch {
      return {
        model: "",
        baseUrl: "",
        backend: "openai",
        profileId: "",
        profileName: "",
        destinationHost: "(unknown)",
        isLocal: false,
        sessionCap: 1,
      };
    }
  }

  /** Pricing lookup for a model id via the catalog. Catalog fetch is
   * cheap and cached server-side, so we just call it each time rather
   * than wiring a per-component cache. Returns null when the model
   * isn't listed — cost displays as "?" in that case. */
  private async priceFor(modelId: string) {
    if (!modelId || !this.llmConfigHost) return null;
    try {
      const cat = await this.llmConfigHost.getProviderCatalog({});
      return findModelPricing(modelId, cat.providers ?? []);
    } catch {
      return null;
    }
  }

  /** Live estimate under the model indicator. Only renders on non-local
   * routes — local models don't cost money and don't need a cost nag.
   * Shows nothing until the composer has any content, so an empty
   * composer on a remote route stays clean. */
  private renderCostEstimate() {
    if (this.activeRouteIsLocal) return nothing;
    const bytes = this.composerTextLength + this.composerAttachmentBytes;
    if (bytes === 0) return nothing;
    const tokens = estimateTokensFromChars(bytes);
    const cost = estimateCostUsd(tokens, tokens, this.activeModelPricing);
    const costStr =
      cost === 0
        ? this.activeModelPricing
          ? "free"
          : "?"
        : cost < 0.001
          ? "<$0.001"
          : `~$${cost.toFixed(3)}`;
    return html`<span class="model-indicator-sep" part="model-indicator-sep">·</span>
      <span
        class="model-indicator-estimate"
        part="model-indicator-estimate"
        title="Rough estimate: input tokens are chars/4; output assumed equal. Real cost comes back with the turn."
      >
        ≈${tokens.toLocaleString()}t · ${costStr}
      </span>`;
  }

  private renderPendingConfirmation() {
    if (!this.pendingSend) return nothing;
    const p = this.pendingSend;
    const costStr =
      p.costEstimateUsd > 0
        ? `~$${p.costEstimateUsd.toFixed(3)}`
        : "pricing unknown — check catalog";
    const routeLine = p.route.profileName
      ? `${p.route.destinationHost} · profile: ${p.route.profileName}`
      : p.route.destinationHost;
    const projectedTotal = this.sessionCostUsd + p.costEstimateUsd;
    const title = p.overCap ? "Session budget cap reached" : "Confirm remote call";
    return html`
      <div
        class="presend-confirm ${p.overCap ? "over-cap" : ""}"
        part="presend-confirm ${p.overCap ? "over-cap" : ""}"
        role="alertdialog"
        aria-labelledby="presend-title"
      >
        <div class="presend-head" part="presend-head">
          <span class="presend-icon" part="presend-icon" aria-hidden="true"
            >${p.overCap ? "🛑" : "⚠"}</span
          >
          <strong id="presend-title">${title}</strong>
        </div>
        <dl class="presend-meta" part="presend-meta">
          <dt>destination</dt>
          <dd>${routeLine}</dd>
          <dt>model</dt>
          <dd>${p.route.model || "(unset)"}</dd>
          <dt>input</dt>
          <dd>≈ ${p.inputTokensEstimate.toLocaleString()} tokens</dd>
          <dt>turn cost</dt>
          <dd>${costStr}</dd>
          ${this.sessionCostUsd > 0 || p.overCap
            ? html`<dt>session so far</dt>
                <dd>$${this.sessionCostUsd.toFixed(3)} of $${p.route.sessionCap.toFixed(2)} cap</dd>
                <dt>projected total</dt>
                <dd
                  class=${p.overCap ? "over-cap-value" : ""}
                  part=${p.overCap ? "over-cap-value" : nothing}
                >
                  $${projectedTotal.toFixed(3)}
                </dd>`
            : nothing}
        </dl>
        <p class="presend-note" part="presend-note">
          ${p.overCap
            ? html`This turn would push session spend past the configured
                <code>$${p.route.sessionCap.toFixed(2)}</code> session cap. Confirming proceeds with
                this turn; the next over-cap turn will prompt again. Raise the cap in your app's
                settings if you want to turn the prompts off.`
            : html`Your API key + this prompt will be sent to
                <code>${p.route.destinationHost}</code>. Confirming remembers the route for this
                session — subsequent turns on the same route don't re-prompt until the model, base
                URL, or profile changes.`}
        </p>
        <div class="presend-actions" part="presend-actions">
          <button
            type="button"
            class="presend-btn cancel"
            part="presend-btn cancel"
            @click=${() => {
              if (this.pendingSend === p) this.pendingSend = null;
            }}
          >
            cancel
          </button>
          <button
            type="button"
            class="presend-btn confirm"
            part="presend-btn confirm"
            @click=${() => void this.send(p.submission, p)}
          >
            send
          </button>
        </div>
      </div>
    `;
  }

  // Retry after a mid-stream failure.
  private retryLast() {
    const last = this.turns.length - 1;
    if (last < 1) return;
    const assistant = this.turns[last];
    const user = this.turns[last - 1];
    if (!assistant?.error || user?.role !== MessageRole.USER) return;
    const replaceId = user.id.startsWith("local-") ? "" : user.id;
    const attachments = user.attachments ?? [];
    void this.send({
      text: user.content,
      attachments,
      replaceFromMessageId: replaceId,
      sliceAt: last - 1,
    });
  }

  // Regenerate: drop the last user+assistant pair from the client view
  // and re-run generation with the same user text.
  private regenerateLast() {
    const last = this.turns.length - 1;
    if (last < 1 || this.sending) return;
    const a = this.turns[last];
    const u = this.turns[last - 1];
    if (!a || !u) return;
    if (a.role !== MessageRole.ASSISTANT || u.role !== MessageRole.USER) return;
    if (a.streaming) return;
    if (a.id.startsWith("local-") || u.id.startsWith("local-")) return;
    const attachments = u.attachments ?? [];
    void this.send({ text: u.content, attachments, replaceFromMessageId: u.id, sliceAt: last - 1 });
  }

  @state() private announcement = "";
  private announce(msg: string) {
    this.announcement = msg;
    clearTimeout(this.announcementTimer);
    this.announcementTimer = setTimeout(() => {
      this.announcement = "";
    }, 3000);
  }

  // ── Child component event handlers ──────────────────────────────
  private onComposerSend = (e: CustomEvent<{ text: string; attachments: ClientAttachment[] }>) => {
    const draft = this.getComposer()?.draft;
    if (draft) void this.send({ text: e.detail.text, attachments: e.detail.attachments, draft });
  };

  private onComposerStop = () => this.stop();

  private onComposerError = (e: CustomEvent<{ message: string }>) => {
    this.error = e.detail.message;
  };

  private onComposerAnnounce = (e: CustomEvent<{ message: string }>) => {
    this.announce(e.detail.message);
  };

  private onComposerInputChanged = (
    e: CustomEvent<{ textLength: number; attachmentBytes: number }>,
  ) => {
    if (this.pendingSend?.submission.draft && !this.pendingSend.current()) this.pendingSend = null;
    if (e.detail.attachmentBytes) this.draftWarning = "";
    this.composerTextLength = e.detail.textLength;
    this.composerAttachmentBytes = e.detail.attachmentBytes;
  };

  // Slash-action dispatch. Composer parses /model, /profile etc. and
  // fires this event; we handle the RPC and surface success/failure
  // through the toast system. Keeping the RPC out of the composer
  // means new actions can be added by editing chat-view alone.
  private onComposerSlashAction = async (e: CustomEvent<{ command: string; args: string[] }>) => {
    const { command, args } = e.detail;
    const host = this.llmConfigHost;
    if (!host || !this.owns()) return;
    const request = ++this.commandRequest;
    const active = this.conversationGuard();
    const current = () =>
      active() && request === this.commandRequest && host === this.llmConfigHost;
    this.sendRequest++;
    this.pendingSend = null;
    this.confirmedRouteKey = null;
    try {
      if (command === "model") {
        const modelId = args[0] ?? "";
        if (!modelId) {
          toast(this, "usage: /model <model-id>", "warn");
          return;
        }
        // Validate before committing. Setting LLM_MODEL to an ID that
        // isn't callable on the current backend leaves the config in
        // a broken state where every subsequent turn 404s — or worse,
        // accidentally sends a request under a misconfigured route.
        // `/profile` already validates (line below) via listProfiles;
        // `/model` needs to check catalog + local + routing context.
        const availability = await this.checkModelAvailability(modelId);
        if (!current()) return;
        if (!availability.ok) {
          toast(this, availability.reason, "warn");
          return;
        }
        await host.updateConfig({ key: "LLM_MODEL", value: modelId });
        if (!current()) return;
        toast(this, `model set to ${modelId}`, "success");
      } else if (command === "profile") {
        const name = args[0] ?? "";
        if (!name) {
          toast(this, "usage: /profile <name>", "warn");
          return;
        }
        const resp = await host.listProfiles({});
        if (!current()) return;
        const match = resp.profiles?.find((p) => p.name === name);
        if (!match) {
          toast(this, `no profile named "${name}" — check spelling`, "warn");
          return;
        }
        await host.activateProfile({ id: match.id });
        if (!current()) return;
        toast(this, `profile "${name}" activated`, "success");
      } else {
        toast(this, `unknown slash command: /${command}`, "warn");
      }
      // Refresh the persistent model indicator so the chip under the
      // composer reflects the change the user just made.
      void this.loadActiveModel();
    } catch (err) {
      if (current()) toast(this, err instanceof Error ? err.message : String(err), "error");
    }
  };

  /** Verify that a model ID is callable under the current config.
   * Returns {ok:true} if the ID matches either a local endpoint's
   * advertised model list or a model on a catalog provider whose
   * route (base URL or anthropic backend) is actually configured.
   * The message on failure is actionable — tells the user what's
   * wrong and how to fix it, not just "invalid". */
  private async checkModelAvailability(
    modelId: string,
  ): Promise<{ ok: true } | { ok: false; reason: string }> {
    try {
      if (!this.llmConfigHost) return { ok: false, reason: "No configuration host" };
      const [catResp, localResp, profilesResp, configResp] = await Promise.all([
        this.llmConfigHost.getProviderCatalog({}).catch(() => null),
        this.llmConfigHost.discoverLocalEndpoints({}).catch(() => null),
        this.llmConfigHost.listProfiles({}).catch(() => null),
        this.llmConfigHost.getConfig({}).catch(() => null),
      ]);

      // Any local endpoint advertising this model id → always ok
      // (local providers need no auth).
      for (const ep of localResp?.endpoints ?? []) {
        if ((ep.models ?? []).includes(modelId)) return { ok: true };
      }

      const readConfig = (key: string) =>
        (configResp?.entries ?? []).find((e) => e.key === key)?.value ?? "";
      const ctx = {
        localUrls: (localResp?.endpoints ?? []).map((ep) => ep.url ?? "").filter(Boolean),
        profileBaseUrls: (profilesResp?.profiles ?? []).map((p) => p.baseUrl ?? "").filter(Boolean),
        profileBackends: (profilesResp?.profiles ?? []).map((p) => p.backend ?? "").filter(Boolean),
        configBaseUrl: readConfig("LLM_BASE_URL"),
        configBackend: readConfig("LLM_BACKEND") || "openai",
        configHasKey: !!readConfig("LLM_API_KEY"),
      };

      // Find the catalog provider(s) advertising this model id.
      const providers = (catResp?.providers ?? []).filter((prov) =>
        (prov.models ?? []).some((m) => m.id === modelId),
      );
      if (providers.length === 0) {
        return {
          ok: false,
          reason: `"${modelId}" isn't in the catalog — refresh catalog in settings, or type the model ID exactly`,
        };
      }
      const reachable = providers.filter((p) => isProviderAvailable(p, ctx));
      if (reachable.length === 0) {
        const names = providers.map((p) => p.name).join(", ");
        return {
          ok: false,
          reason: `"${modelId}" needs a configured route for ${names}. Add an API key in settings or create a profile.`,
        };
      }
      return { ok: true };
    } catch (err) {
      // On lookup failure, fail closed: better to reject and let the
      // user retry than to commit a config the validator can't vouch
      // for. The error message surfaces the cause.
      return {
        ok: false,
        reason: `could not verify model availability: ${messageOf(err)}`,
      };
    }
  }

  private onMessageRetry = () => this.retryLast();
  private onMessageRegenerate = () => this.regenerateLast();
  private onMessageEdit = (
    e: CustomEvent<{ text: string; replaceFromMessageId: string; sliceAt: number }>,
  ) => {
    const target = this.turns[e.detail.sliceAt];
    if (!target || target.id !== e.detail.replaceFromMessageId || target.role !== MessageRole.USER)
      return;
    const attachments = target.attachments ?? [];
    void this.send({
      sliceAt: e.detail.sliceAt,
      text: e.detail.text,
      attachments,
      replaceFromMessageId: e.detail.replaceFromMessageId,
    });
  };
  private onUpdateTurns = (e: CustomEvent<{ updater: (turns: Turn[]) => Turn[] }>) => {
    this.turns = e.detail.updater(this.turns);
  };

  private onPrefillExample = (e: CustomEvent<{ text: string }>) => {
    const current = this.conversationGuard();
    requestAnimationFrame(() => {
      if (!current()) return;
      const composer = this.getComposer();
      composer?.setInput(e.detail.text);
      composer?.focusInput();
    });
  };

  private onSidebarSelect = (e: CustomEvent<{ sessionId: string }>) => {
    void this.selectSession(e.detail.sessionId);
  };
  private onSidebarNew = () => this.newChat();
  private onSidebarDelete = (e: CustomEvent<{ sessionId: string }>) =>
    void this.handleDeleteSession(e.detail.sessionId);
  private onSidebarSessionsChanged = () => void this.refreshSessions();

  override render() {
    if (this.state.phase === "loading") {
      return html`<cw-loading-banner heading="loading chat…"></cw-loading-banner>`;
    }
    if (this.state.phase === "error") {
      return html`<div class="boot" part="boot">
        <span class="err" part="err">${this.state.message}</span>
        <button class="retry-btn" part="retry-btn" @click=${() => void this.loadSessions()}>
          retry
        </button>
      </div>`;
    }
    const s = this.state;
    return html`
      <div
        class=${classMap({
          layout: true,
          focused: this.focusMode !== "off",
          zen: this.focusMode === "zen",
          "drawer-open": this.drawerOpen,
        })}
        part="layout ${this.focusMode !== "off" ? "focused" : ""} ${this.focusMode === "zen"
          ? "zen"
          : ""} ${this.drawerOpen ? "drawer-open" : ""}"
        role="main"
        @keydown=${(e: KeyboardEvent) => {
          if (e.key === "Escape" && this.drawerOpen && !e.isComposing && !e.defaultPrevented) {
            e.preventDefault();
            e.stopPropagation();
            this.closeDrawer();
          }
        }}
      >
        <button
          class="drawer-toggle"
          part="drawer-toggle"
          @click=${() => this.toggleDrawer()}
          type="button"
          aria-controls="chat-sessions"
          aria-expanded=${this.drawerOpen ? "true" : "false"}
        >
          <span aria-hidden="true">☰</span> Sessions
        </button>
        ${this.drawerOpen
          ? html`<div
              class="drawer-backdrop"
              part="drawer-backdrop"
              @click=${() => this.closeDrawer()}
            ></div>`
          : nothing}
        <aside
          id="chat-sessions"
          class="sidebar"
          part="sidebar"
          aria-label="Chat sessions"
          tabindex="-1"
        >
          <cw-session-sidebar
            part="session-sidebar"
            exportparts="new, plus, session-filter, sidebar-label, sessions, sidebar-empty, sess-row, sess, selected, rename-input, sess-title, sess-meta, sess-pin, pinned, sess-delete, confirming"
            .sessions=${s.sessions}
            .selected=${s.selected ?? ""}
            .repoId=${this.repoId}
            @gc:select-session=${this.onSidebarSelect}
            @gc:new-chat=${this.onSidebarNew}
            @gc:delete-session=${this.onSidebarDelete}
            @gc:sessions-changed=${this.onSidebarSessionsChanged}
            @gc:error=${this.onComposerError}
          ></cw-session-sidebar>
        </aside>

        <section class="pane" part="pane" ?inert=${this.drawerOpen}>
          <div class="pane-hd" part="pane-hd">
            ${this.sessionTokensIn || this.sessionTokensOut
              ? html`<span class="session-tokens" part="session-tokens"
                  >${fmtNum(this.sessionTokensIn)} in · ${fmtNum(this.sessionTokensOut)} out ·
                  ${estimateCost("", this.sessionTokensIn, this.sessionTokensOut)}</span
                >`
              : nothing}
            ${s.selected
              ? html`<button
                  class="export-btn"
                  part="export-btn"
                  @click=${() => this.exportSession()}
                  title="Export as markdown"
                  aria-label="Export session"
                >
                  ↓ export
                </button>`
              : nothing}
            <button
              class="focus-btn"
              part="focus-btn"
              @click=${this.toggleFocus}
              aria-label=${focusNextLabel(this.focusMode)}
              aria-pressed=${this.focusMode !== "off" ? "true" : "false"}
              title=${focusNextLabel(this.focusMode)}
            >
              ${focusGlyph(this.focusMode)}
              <span class="focus-label" part="focus-label"
                >${focusButtonLabel(this.focusMode)}</span
              >
            </button>
          </div>

          ${this.history === "failed" && s.selected
            ? html`<div class="boot" part="boot">
                <p role="alert">${this.error}</p>
                <button
                  class="retry-btn"
                  part="retry-btn"
                  @click=${() => void this.loadHistory(s.selected!)}
                >
                  Retry conversation
                </button>
              </div>`
            : this.history === "loading"
              ? html`<cw-loading-banner heading="loading conversation…"></cw-loading-banner>`
              : this.turns.length === 0
                ? html`<div class="dashboard-wrap" part="dashboard-wrap">
                    <cw-chat-dashboard
                      part="dashboard"
                      exportparts="empty-chat, empty-title, empty-sub, empty-examples, example, example-head, example-body, recent-activity, recent-title, activity-text, loading"
                      .repoId=${this.repoId}
                      @gc:prefill-example=${this.onPrefillExample}
                    >
                      <slot name="empty-state" slot="empty-state">
                        <div class="empty-title" part="empty-title">Ready when you are</div>
                        <p class="empty-sub" part="empty-sub">
                          Ask a question, describe a task, or attach context to begin.
                        </p>
                      </slot>
                    </cw-chat-dashboard>
                  </div>`
                : html`<cw-message-list
                    part="message-list"
                    exportparts="messages, messages-inner, turn, user, assistant, system, turn-label, turn-model, turn-actions, turn-action, primary, body, md, cursor, turn-attachments, turn-warnings, turn-warning, token-info, thinking-block, is-streaming, thinking-head, thinking-label, thinking-caret, thinking-body, tool-events, tool-event, running, done, error, tool-event-head, tool-dot, tool-dot--running, tool-dot--done, tool-dot--error, tool-name, tool-summary, tool-caret, tool-body, tool-body-label, tool-body-pre, is-error, attachment, attachment-chip, is-image, is-file, attachment-thumb, attachment-glyph, attachment-meta, attachment-name, attachment-size, edit-input, edit-actions"
                    .turns=${this.turns}
                    .sending=${this.sending}
                    ?unfocused=${this.focusMode === "focus"}
                    @gc:retry=${this.onMessageRetry}
                    @gc:regenerate=${this.onMessageRegenerate}
                    @gc:edit-turn=${this.onMessageEdit}
                    @gc:update-turns=${this.onUpdateTurns}
                  ></cw-message-list>`}
          ${this.pendingSend ? this.renderPendingConfirmation() : nothing}
          ${this.activeModel
            ? html`<div
                class="model-indicator"
                part="model-indicator"
                role="status"
                aria-live="polite"
              >
                <span class="model-indicator-label" part="model-indicator-label">Model</span>
                <span class="model-indicator-value" part="model-indicator-value"
                  >${this.activeModel}</span
                >
                ${this.activeProfileName
                  ? html`<span class="model-indicator-sep" part="model-indicator-sep">·</span>
                      <span class="model-indicator-profile" part="model-indicator-profile"
                        >${this.activeProfileName}</span
                      >`
                  : nothing}
                ${this.renderCostEstimate()}
              </div>`
            : nothing}
          <cw-composer
            ?inert=${this.history !== "ready"}
            part="composer"
            exportparts="composer, drag-active, mention-open, composer-inner, input, attachment-strip, attachment, attachment-chip, is-image, is-file, removable, attachment-thumb, attachment-glyph, attachment-meta, attachment-name, attachment-size, attachment-remove, mention-picker, with-preview, mention-list, mention-item, active, mention-preview, preview-code, preview-state, preview-error, slash-list, arg-list, slash-item, arg-item, slash-label, slash-hint, slash-example, slash-category, arg-label, composer-row, composer-hint, err, dim, attach-input, attach-btn, send, stop, command-help, command-help-shell, command-help-header, command-help-kicker, command-help-close, command-help-toolbar, command-help-search, command-help-body, command-help-group, command-help-grid, command-help-item, command-help-copy, command-help-empty, command-help-footer, command-help-key"
            .repoId=${this.repoId}
            .sending=${this.sending}
            .errorMsg=${this.history === "ready" ? this.error || this.draftWarning : ""}
            .placeholder=${this.composerPlaceholder}
            ?unfocused=${this.focusMode === "focus"}
            @gc:send=${this.onComposerSend}
            @gc:stop=${this.onComposerStop}
            @gc:error=${this.onComposerError}
            @gc:announce=${this.onComposerAnnounce}
            @gc:slash-action=${this.onComposerSlashAction}
            @gc:input-changed=${this.onComposerInputChanged}
          ></cw-composer>
        </section>
        <div class="sr-only" part="sr-only" role="status" aria-live="assertive">
          ${this.announcement}
        </div>
      </div>
    `;
  }

  static override styles = css`
    ${browserStyles}
    :host([hidden]) {
      display: none !important;
    }
    :host {
      display: flex;
      flex: 1;
      min-height: 0;
      min-width: 0;
      container-type: inline-size;
      contain-intrinsic-inline-size: 52rem;
    }
    .boot {
      padding: var(--space-7, 2rem);
    }
    .layout {
      display: grid;
      grid-template-columns: var(--sidebar-width, 16rem) 1fr;
      flex: 1;
      min-height: 0;
      min-width: 0;
    }
    .layout.focused {
      grid-template-columns: 0 1fr;
    }
    .layout.focused .sidebar {
      visibility: hidden;
    }
    /* Tighter content max-width so reading is easier in zen. */
    .layout.zen {
      --content-max-width: 68ch;
    }
    .sidebar {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
      border-inline-end: 1px solid var(--cw-border-color);
      background: Canvas;
    }
    .sidebar cw-session-sidebar {
      display: flex;
      flex-direction: column;
      flex: 1;
      min-height: 0;
    }
    .pane {
      display: flex;
      flex-direction: column;
      min-height: 0;
      min-width: 0;
      position: relative;
      background: Canvas;
    }
    .pane-hd {
      display: flex;
      min-height: 3rem;
      align-items: center;
      justify-content: flex-end;
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      border-block-end: 1px solid var(--cw-border-color);
      flex-shrink: 0;
    }
    .export-btn {
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      border-color: transparent;
      color: inherit;
      background: transparent;
      cursor: pointer;
    }
    .focus-btn {
      display: flex;
      align-items: center;
      gap: var(--space-1, 0.25rem);
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      border-color: transparent;
      color: inherit;
      background: transparent;
      cursor: pointer;
    }
    .export-btn:hover,
    .focus-btn:hover {
      background: ButtonFace;
    }
    .session-tokens {
      margin-right: auto;
    }
    /* Pre-send confirmation card. Rendered above the composer when the
       user submits a turn that would call a remote paid provider they
       haven't confirmed yet this session. Deliberately prominent —
       we're asking for explicit consent before money leaves the wallet. */
    .presend-confirm {
      max-width: var(--content-max-width, 52rem);
      margin: 0 auto var(--space-2, 0.5rem);
      padding: var(--space-3, 0.75rem) var(--space-4, 1rem);
    }
    .presend-head {
      display: flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      margin-bottom: var(--space-2, 0.5rem);
    }
    .presend-meta {
      display: grid;
      grid-template-columns: max-content 1fr;
      column-gap: var(--space-3, 0.75rem);
      row-gap: var(--space-1, 0.25rem);
      margin: var(--space-2, 0.5rem) 0;
    }
    .presend-meta dd {
      margin: 0;
    }
    .presend-note {
      margin: var(--space-2, 0.5rem) 0;
    }
    .presend-note code {
      padding: 0 0.25em;
    }
    .presend-actions {
      display: flex;
      justify-content: flex-end;
      gap: var(--space-2, 0.5rem);
    }
    .presend-btn {
      padding: var(--space-1, 0.25rem) var(--space-4, 1rem);
      cursor: pointer;
    }

    /* Persistent active-model indicator, pinned directly above the
       composer. Kept small and subdued — it's a reminder, not UI chrome.
       Sits inside the same vertical stack as the composer so it doesn't
       overlap messages when scrolled. */
    .model-indicator {
      display: flex;
      align-items: center;
      gap: var(--space-1, 0.25rem);
      color: var(--cw-muted-color);
      font-size: 0.875rem;
      margin: 0 auto var(--space-1, 0.25rem);
      padding: 0 var(--space-7, 2rem);
      min-inline-size: 0;
      max-inline-size: min(100%, var(--content-max-width, 52rem));
      box-sizing: border-box;
      flex-wrap: wrap;
      overflow-wrap: anywhere;
    }
    .dashboard-wrap {
      display: grid;
      flex: 1;
      min-height: 0;
      align-items: center;
      overflow-y: auto;
      padding: var(--space-6, 1.5rem) var(--space-7, 2rem) var(--space-4, 1rem);
    }
    .empty-title {
      margin-bottom: var(--space-2, 0.5rem);
      font-size: 1.25rem;
      font-weight: 650;
    }
    .empty-sub {
      margin: 0;
      color: var(--cw-muted-color);
    }
    cw-message-list {
      flex: 1;
      min-height: 0;
      display: flex;
    }
    .retry-btn {
      margin-top: var(--space-3, 0.75rem);
      padding: var(--space-2, 0.5rem) var(--space-4, 1rem);
      cursor: pointer;
    }
    /* Screen-reader only */
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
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
    .drawer-toggle,
    .drawer-backdrop {
      display: none;
    }
    @container (max-width: 768px) {
      .layout,
      .layout.focused {
        grid-template-columns: minmax(0, 1fr);
        grid-template-rows: auto minmax(0, 1fr);
        isolation: isolate;
      }
      .drawer-toggle {
        display: block;
        justify-self: start;
        min-block-size: 44px;
        padding-inline: var(--space-4, 1rem);
        cursor: pointer;
      }
      .pane,
      .drawer-backdrop,
      .sidebar {
        grid-area: 2 / 1;
      }
      .pane {
        z-index: 0;
      }
      .sidebar,
      .pane-hd {
        display: none;
      }
      .layout.drawer-open .sidebar {
        visibility: visible;
        display: flex;
        z-index: 2;
        justify-self: start;
        inline-size: min(17.5rem, calc(100% - 2rem));
      }
      .drawer-open .drawer-backdrop {
        display: block;
        z-index: 1;
        background: color-mix(in srgb, CanvasText 18%, transparent);
      }
    }
  `;
}
