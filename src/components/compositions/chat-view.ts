/**
 * Use `cw-chat-view` for sessions and streaming replies. Provide a chat host through Lit context and an optional configuration host for model display and commands.
 *
 * @module chat-view
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { consume } from "@lit/context";
import {
  chatHostContext,
  llmConfigHostContext,
  type ChatHost,
  type LlmConfigHost,
} from "../../host.js";
import { isProviderAvailable } from "../../lib/catalog.js";
import {
  type Turn,
  type ClientAttachment,
  type ViewState,
  MessageRole,
  fmtNum,
  messageOf,
  turnFromMessage,
} from "../../lib/chat-types.js";
import { applyMessageChunk } from "../../lib/chunk.js";
import "../primitives/loading-indicator.js";
import "../chat/session-sidebar.js";
import "../chat/message-list.js";
import { retryableReply } from "../chat/turn-role.js";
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

interface Submission {
  text: string;
  attachments: ClientAttachment[];
  draft?: ComposerDraft;
  replaceFromMessageId?: string;
  sliceAt?: number;
}

/** The `empty-state` slot displays caller content when a loaded conversation has no turns. */
@customElement("cw-chat-view")
export class GcChatView extends LitElement {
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
  private announcementTimer?: ReturnType<typeof setTimeout>;
  @state() private drawerOpen = false;
  private drawerObserver?: ResizeObserver;
  @state() private sessionTokensIn = 0;
  @state() private sessionTokensOut = 0;
  @state() private activeModel = "";
  @state() private activeProfileName = "";

  private _lastPrefillNonce = 0;
  private _lastFileMentionNonce = 0;
  private _lastNewChatNonce = 0;

  override willUpdate(changed: Map<string, unknown>) {
    if (changed.has("llmConfigHost") || changed.has("connection")) {
      this.commandRequest++;
      this.activeProfileName = "";
      this.activeModel = "";
      if (this.isConnected) void this.loadActiveModel();
    }
    if (
      this.isConnected &&
      (changed.has("connection") || changed.has("repoId") || changed.has("chatHost"))
    ) {
      this.owner = this.chatHost ? { host: this.chatHost, repoId: this.repoId } : undefined;
      this.clearDrafts();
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
  }

  override connectedCallback() {
    super.connectedCallback();
    this.connection++;
    this.addEventListener("keydown", this.onKeydownLocal);
  }

  private async loadActiveModel() {
    const host = this.llmConfigHost;
    if (!host) return;
    const request = ++this.modelRequest;
    const current = () =>
      this.isConnected && host === this.llmConfigHost && request === this.modelRequest;
    try {
      const [config, profiles] = await Promise.all([host.getConfig({}), host.listProfiles({})]);
      if (!current()) return;
      const active = profiles.profiles.find((p) => p.id === profiles.activeProfileId);
      const model = config.entries.find((entry) => entry.key === "LLM_MODEL");
      this.activeProfileName = active?.name ?? "";
      this.activeModel = active?.model || model?.value || model?.defaultValue || "";
    } catch {
      if (!current()) return;
      this.activeProfileName = "";
      this.activeModel = "";
    }
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.owner = undefined;
    this.chatHost = undefined;
    this.llmConfigHost = undefined;
    this.commandRequest++;
    this.modelRequest++;
    this.clearDrafts();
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
    const active = this.abortController;
    this.abortController = null;
    active?.abort();
    this.sending = false;
    this.history = "ready";
    this.turns = [];
    this.error = "";
    this.closeDrawer();
    this.sessionTokensIn = this.sessionTokensOut = 0;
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
    try {
      const { renderMarkdown } = await loadMarkdown();
      if (!current()) return;
      await Promise.all(
        targets.map(async ({ id, content }) => {
          const rendered = await renderMarkdown(content);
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

  private async handleDeleteSession(sessionId: string) {
    const owner = this.owner;
    if (!owner || !this.owns(owner)) return;
    try {
      await owner.host.deleteSession({ sessionId });
      if (!this.owns(owner)) return;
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

  private async send(opts: Submission): Promise<void> {
    const text = opts.text.trim();
    const attachments = opts.attachments;
    if (
      (!text && !attachments.length) ||
      !this.chatHost ||
      !this.owns() ||
      this.sending ||
      this.history !== "ready" ||
      this.state.phase !== "ready"
    )
      return;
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
    this.sending = true;
    this.error = "";
    this.announce("Sending message");

    const ac = new AbortController();
    this.abortController = ac;
    const active = this.conversationGuard();
    const current = () => active() && this.abortController === ac;
    const offset = opts.sliceAt ?? this.turns.length;
    let received = false;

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
        const id = kind.case === "started" || kind.case === "done" ? kind.value.sessionId : "";
        if (id && this.state.selected && this.state.selected !== id)
          throw new Error("Reply belongs to another conversation");

        // A host can refuse before yielding. Keep the draft and any turns an
        // edit or regeneration would replace until the first chunk arrives.
        const pair = applyMessageChunk(
          received
            ? { user: this.turns[offset], assistant: this.turns[offset + 1] }
            : { user: userTurn, assistant: assistantTurn },
          chunk,
        );
        if (!received) {
          received = true;
          if (opts.draft && this.getComposer()?.draft === opts.draft) this.restoreDraft();
          this.getMessageList()?.pinToBottom();
        }
        this.turns = [...this.turns.slice(0, offset), pair.user, pair.assistant];
        this.getMessageList()?.scrollToBottom();
        if (id && !this.state.selected) {
          this.state = { ...this.state, selected: id };
          this.dispatchNav({ sessionId: id });
          if (!current()) break;
          if (kind.case === "started") void this.refreshSessions();
        }
        if (kind.case === "cardHit") {
          this.announce(
            `Answer served from knowledge base cache, hit ${kind.value.hitCount} times`,
          );
          void this.renderHistoricalMarkdown([pair.assistant]);
        }
        if (kind.case === "done") {
          this.sessionTokensIn += pair.assistant.tokensIn ?? 0;
          this.sessionTokensOut += pair.assistant.tokensOut ?? 0;
          this.error = kind.value.error || "";
          void this.renderHistoricalMarkdown([pair.assistant]);
          if (!sessionId && kind.value.sessionId) void this.refreshSessions();
          break;
        }
      }
      if (current() && (!received || this.turns[offset + 1]?.streaming))
        throw new Error(
          ac.signal.aborted ? "Response stopped" : "Response ended before completion",
        );
    } catch (e) {
      if (current()) {
        this.error = messageOf(e);
        if (!received) return;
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

  // Retry after a mid-stream failure.
  private retryLast() {
    if (this.sending || !retryableReply(this.turns)) return;
    const last = this.turns.length - 1;
    const user = this.turns[last - 1];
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
    if (e.detail.attachmentBytes) this.draftWarning = "";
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
          reason: `"${modelId}" isn't in the catalog. Check the model ID.`,
        };
      }
      const reachable = providers.filter((p) => isProviderAvailable(p, ctx));
      if (reachable.length === 0) {
        const names = providers.map((p) => p.name).join(", ");
        return {
          ok: false,
          reason: `"${modelId}" needs a configured route for ${names}.`,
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
    const layout = this.drawerOpen ? "layout drawer-open" : "layout";
    return html`
      <div
        class=${layout}
        part=${layout}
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
          ${this.sessionTokensIn || this.sessionTokensOut
            ? html`<span class="session-tokens" part="session-tokens"
                >${fmtNum(this.sessionTokensIn)} in · ${fmtNum(this.sessionTokensOut)} out</span
              >`
            : nothing}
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
                ? html`<slot name="empty-state"></slot>`
                : html`<cw-message-list
                    part="message-list"
                    exportparts="messages, messages-inner, turn, user, assistant, system, turn-label, turn-model, turn-actions, turn-action, primary, body, md, cursor, turn-attachments, turn-warnings, turn-warning, token-info, thinking-block, is-streaming, thinking-head, thinking-label, thinking-caret, thinking-body, tool-events, tool-event, running, done, error, tool-event-head, tool-dot, tool-dot--running, tool-dot--done, tool-dot--error, tool-name, tool-summary, tool-caret, tool-body, tool-body-label, tool-body-pre, is-error, attachment, attachment-chip, is-image, is-file, attachment-thumb, attachment-glyph, attachment-meta, attachment-name, attachment-size, edit-input, edit-actions"
                    .turns=${this.turns}
                    .sending=${this.sending}
                    @gc:retry=${this.onMessageRetry}
                    @gc:regenerate=${this.onMessageRegenerate}
                    @gc:edit-turn=${this.onMessageEdit}
                    @gc:update-turns=${this.onUpdateTurns}
                  ></cw-message-list>`}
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
    .sidebar {
      display: flex;
      flex-direction: column;
      min-height: 0;
      overflow: hidden;
      border-inline-end: 1px solid var(--_cw-border);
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
    }
    .session-tokens {
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      border-block-end: 1px solid var(--_cw-border);
    }
    /* Persistent active-model indicator, pinned directly above the
       composer. Kept small and subdued — it's a reminder, not UI chrome.
       Sits inside the same vertical stack as the composer so it doesn't
       overlap messages when scrolled. */
    .model-indicator {
      display: flex;
      align-items: center;
      gap: var(--space-1, 0.25rem);
      color: var(--_cw-muted);
      font-size: 0.875em;
      margin: 0 auto var(--space-1, 0.25rem);
      padding: 0 var(--space-7, 2rem);
      min-inline-size: 0;
      max-inline-size: min(100%, var(--content-max-width, 52rem));
      box-sizing: border-box;
      flex-wrap: wrap;
      overflow-wrap: anywhere;
    }
    slot[name="empty-state"] {
      display: block;
      flex: 1;
      min-height: 0;
      overflow: auto;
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
      .layout {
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
      .session-tokens {
        display: none;
      }
      .layout.drawer-open .sidebar {
        display: flex;
        z-index: 2;
        color: CanvasText;
        background: Canvas;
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
