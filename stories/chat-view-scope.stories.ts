import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, fn, waitFor } from "storybook/test";
import { html } from "lit";
import { GcChatView } from "@jpahd/chatworks/chat-view";
import { chunk } from "@jpahd/chatworks/chunk";
import { MessageRole, type Turn } from "@jpahd/chatworks/chat-types";
import type { ChatHost } from "@jpahd/chatworks/host";
import {
  createStoryChatHost,
  createStoryLlmConfigHost,
  storyMessages,
  storySessions,
} from "./support/story-host.js";

void GcChatView;

const meta = {
  title: "Compositions/Chat view/Conversation scope",
  component: "cw-chat-view",
  render: () => html`<cw-story-host .chatHost=${createStoryChatHost()}>
    <div style="height:760px;display:flex"><cw-chat-view repoId="storybook"></cw-chat-view></div>
  </cw-story-host>`,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function fixture(canvas: HTMLElement) {
  const host = canvas.querySelector("cw-story-host")!;
  const view = canvas.querySelector<GcChatView>("cw-chat-view")!;
  const root = view.shadowRoot!;
  await waitFor(() => expect(root.querySelector("cw-session-sidebar")).not.toBeNull());
  const sidebar = root.querySelector("cw-session-sidebar")!;
  const composer = root.querySelector("cw-composer")!;
  await sidebar.updateComplete;
  await composer.updateComplete;
  const choose = (index: number) =>
    sidebar.shadowRoot!.querySelectorAll<HTMLButtonElement>(".sess")[index].click();
  const submit = async (text: string) => {
    composer.setInput(text);
    await composer.updateComplete;
    composer.shadowRoot!.querySelector<HTMLButtonElement>(".send")!.click();
  };
  return { host, view, root, sidebar, composer, choose, submit };
}

export const HostOwnedSend: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, composer, submit } = await fixture(canvasElement);
    const sent: string[] = [];
    host.chatHost.sendMessage = async function* ({ text }) {
      sent.push(text);
      yield chunk.token("Ready.");
      yield chunk.done({
        sessionId: "new",
        userMessageId: "u",
        assistantMessageId: "a",
        tokenCountIn: 12,
        tokenCountOut: 3,
        model: "garden",
        error: "",
      });
    };
    await submit("Start a plan");
    await waitFor(() =>
      expect(root.querySelector('[part="session-tokens"]')).toHaveTextContent(/^12 in · 3 out$/),
    );
    expect(sent).toEqual(["Start a plan"]);
    expect(composer.draft.text).toBe("");
    expect(root.querySelector("cw-message-list")!.turns[1].model).toBe("garden");
  },
};

export const HostRefusal: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, composer, submit } = await fixture(canvasElement);
    const send = host.chatHost.sendMessage;
    host.chatHost.sendMessage = async function* (request, options) {
      if (request.text === "Start a plan") throw new Error("Session is read-only");
      yield* send(request, options);
    };
    await submit("Start a plan");
    await waitFor(() => expect(composer.errorMsg).toBe("Session is read-only"));
    expect(root.querySelector("cw-message-list")).toBeNull();
    expect(composer.draft.text).toBe("Start a plan");
    expect(composer.sending).toBe(false);
  },
};

export const RefusedRegeneration: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, composer, choose } = await fixture(canvasElement);
    choose(0);
    await waitFor(() => expect(root.querySelector("cw-message-list")?.turns.length).toBe(2));
    const list = root.querySelector("cw-message-list")!;
    composer.setInput("Unrelated draft");
    host.chatHost.sendMessage = () => {
      throw new Error("Cannot replace this reply");
    };
    list
      .shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Regenerate response"]')!
      .click();
    await waitFor(() => expect(composer.errorMsg).toBe("Cannot replace this reply"));
    expect(list.turns[1].content).toBe(storyMessages[1].content);
    expect(composer.draft.text).toBe("Unrelated draft");
  },
};

export const StopBeforeReply: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, composer, submit } = await fixture(canvasElement);
    const release = Promise.withResolvers<void>();
    let signal: AbortSignal | undefined;
    host.chatHost.sendMessage = async function* (_, options) {
      signal = options?.signal;
      await release.promise;
      yield chunk.token("Late reply");
    };
    await submit("Start a plan");
    await waitFor(() => expect(signal).toBeDefined());
    composer.shadowRoot!.querySelector<HTMLButtonElement>(".stop")!.click();
    release.resolve();
    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(composer.sending).toBe(false));
    expect(composer.draft.text).toBe("Start a plan");
    expect(root.querySelector("cw-message-list")).toBeNull();
  },
};

export const RetryInterruptedReply: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, composer, submit } = await fixture(canvasElement);
    const sent: string[] = [];
    host.chatHost.sendMessage = async function* ({ text }) {
      sent.push(text);
      if (sent.length === 1) {
        yield chunk.token("Partial reply");
        throw new Error("Connection lost");
      }
      yield chunk.token("Complete reply");
      yield chunk.done({
        sessionId: "new",
        userMessageId: "u",
        assistantMessageId: "a",
        tokenCountIn: 4,
        tokenCountOut: 2,
        model: "garden",
        error: "",
      });
    };
    await submit("Start a plan");
    await waitFor(() => expect(composer.errorMsg).toBe("Connection lost"));
    const list = root.querySelector("cw-message-list")!;
    expect(list.turns[1].content).toBe("Partial reply");
    expect(composer.draft.text).toBe("");
    composer.setInput("Next question");
    await list.updateComplete;
    list.shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Retry"]')!.click();
    await waitFor(() => expect(list.turns[1].content).toBe("Complete reply"));
    expect(list.turns).toHaveLength(2);
    expect(sent).toEqual(["Start a plan", "Start a plan"]);
    expect(composer.draft.text).toBe("Next question");
    expect(composer.errorMsg).toBe("");
  },
};

export const CallerControls: Story = {
  render: () => {
    const config = createStoryLlmConfigHost();
    config.getConfig = fn(config.getConfig);
    config.listProfiles = fn(config.listProfiles);
    config.getProviderCatalog = fn(config.getProviderCatalog);
    config.discoverLocalEndpoints = fn(config.discoverLocalEndpoints);
    config.updateConfig = fn(config.updateConfig);
    config.activateProfile = fn(config.activateProfile);
    return html`<cw-story-host .llmConfigHost=${config}>
      <div style="height:760px;display:flex">
        <cw-chat-view repoId="storybook">
          <span slot="controls">Model: Garden</span>
        </cw-chat-view>
      </div>
    </cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const { host, view, composer, submit } = await fixture(canvasElement);
    const config = host.llmConfigHost;
    const actions: unknown[] = [];
    host.addEventListener("gc:slash-action", (event) => actions.push(event.detail));
    host.chatHost.sendMessage = fn(host.chatHost.sendMessage);
    await submit("/model garden");
    await submit("/profile Shared Garden");
    view.slashCommands = [
      {
        trigger: "plan",
        kind: "action",
        label: "/plan",
        hint: "Open a plan",
        example: "/plan herbs",
      },
    ];
    await view.updateComplete;
    await submit("/plan herbs");
    expect(actions).toEqual([
      { command: "model", args: ["garden"] },
      { command: "profile", args: ["Shared Garden"] },
      { command: "plan", args: ["herbs"] },
    ]);
    expect(host.chatHost.sendMessage).not.toHaveBeenCalled();
    expect(config.getConfig).not.toHaveBeenCalled();
    expect(config.listProfiles).not.toHaveBeenCalled();
    expect(config.getProviderCatalog).not.toHaveBeenCalled();
    expect(config.discoverLocalEndpoints).not.toHaveBeenCalled();
    expect(config.updateConfig).not.toHaveBeenCalled();
    expect(config.activateProfile).not.toHaveBeenCalled();
    const label = view.querySelector('[slot="controls"]')!;
    const slot = composer.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="controls"]')!;
    expect(slot.assignedElements({ flatten: true })).toEqual([label]);
    expect(label.checkVisibility()).toBe(true);
    expect(label).toHaveTextContent("Model: Garden");
  },
};

export const SessionDrafts: Story = {
  play: async ({ canvasElement }) => {
    const { view, root, composer, choose } = await fixture(canvasElement);
    const attachment = {
      filename: "garden.txt",
      mimeType: "text/plain",
      size: 1,
      data: new Uint8Array([42]),
    };
    const draft = { text: "New conversation", attachments: [attachment] };
    composer.restoreDraft(draft);
    choose(0);
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns.length).toBe(storyMessages.length),
    );
    expect(composer.draft).toEqual({ text: "", attachments: [] });
    composer.setInput("  /diff main");
    choose(1);
    await waitFor(() => expect(composer.inert).toBe(false));
    expect(composer.draft.text).toBe("");
    composer.setInput("Review");
    choose(0);
    await waitFor(() =>
      expect(composer.shadowRoot!.querySelector("textarea")!.value).toBe("  /diff main"),
    );
    expect(composer.draft.attachments).toHaveLength(0);
    choose(0);
    await composer.updateComplete;
    expect(composer.draft).toEqual(draft);
    expect(composer.shadowRoot!.querySelector("cw-attachment")?.attachment?.filename).toBe(
      "garden.txt",
    );
    view.repoId = "another";
    await view.updateComplete;
    await waitFor(() => expect(root.querySelector("cw-composer")?.draft.text).toBe(""));
    expect(root.querySelector("cw-composer")!.draft.attachments).toHaveLength(0);
    expect(composer.draft.attachments).toHaveLength(0);
    root
      .querySelector("cw-session-sidebar")!
      .shadowRoot!.querySelector<HTMLButtonElement>(".sess")!
      .click();
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns.length).toBe(storyMessages.length),
    );
    expect(root.querySelector("cw-composer")!.draft.text).toBe("");
  },
};

export const DelayedHistory: Story = {
  play: async ({ canvasElement }) => {
    const { host, view, root, sidebar, choose } = await fixture(canvasElement);
    const first = Promise.withResolvers<Awaited<ReturnType<ChatHost["getSession"]>>>();
    const get = host.chatHost.getSession;
    let reads = 0;
    host.chatHost.getSession = (request) => (++reads === 1 ? first.promise : get(request));
    choose(0);
    choose(1);
    choose(0);
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns[0].content).toContain("planting tasks"),
    );
    first.resolve({
      session: storySessions[0],
      messages: [{ ...storyMessages[0], content: "Expired history" }],
    });
    await first.promise;
    await view.updateComplete;
    expect(sidebar.selected).toBe(storySessions[0].id);
    expect(root.querySelector("cw-message-list")!.turns[0].content).toContain("planting tasks");
  },
};

export const SwitchDuringStream: Story = {
  play: async ({ canvasElement }) => {
    const { host, view, root, sidebar, choose, submit } = await fixture(canvasElement);
    const release = Promise.withResolvers<void>();
    const finished = Promise.withResolvers<void>();
    let signal: AbortSignal | undefined;
    host.chatHost.sendMessage = async function* (_, options) {
      signal = options?.signal;
      try {
        yield chunk.token("Visible partial");
        await release.promise;
        // A non-cooperative transport: the view must ignore late chunks too.
        yield chunk.done({
          sessionId: "expired",
          userMessageId: "u",
          assistantMessageId: "a",
          tokenCountIn: 1,
          tokenCountOut: 1,
          model: "old",
          error: "Expired reply",
        });
      } finally {
        finished.resolve();
      }
    };
    await submit("Try this");
    await waitFor(() =>
      expect(
        root.querySelector("cw-message-list")?.shadowRoot?.querySelectorAll("cw-chat-turn")[1]
          ?.shadowRoot?.textContent,
      ).toContain("Visible partial"),
    );
    choose(0);
    expect(signal?.aborted).toBe(true);
    release.resolve();
    await finished.promise;
    await view.updateComplete;
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns[0].content).toContain("planting tasks"),
    );
    expect(sidebar.selected).toBe(storySessions[0].id);
    expect(root.querySelector("cw-composer")!.errorMsg).toBe("");
  },
};

export const InitialSession: Story = {
  render: () => {
    const host = createStoryChatHost();
    const list = host.listSessions;
    let calls = 0;
    host.listSessions = async (request) => {
      if (++calls > 1) throw new Error("Duplicate initial read");
      return list(request);
    };
    return html`<cw-story-host .chatHost=${host}
      ><div style="height:760px;display:flex">
        <cw-chat-view
          .repoId=${"storybook"}
          .initialSessionId=${storySessions[0].id}
        ></cw-chat-view></div
    ></cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const { root, sidebar } = await fixture(canvasElement);
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns).toHaveLength(storyMessages.length),
    );
    expect(sidebar.selected).toBe(storySessions[0].id);
    expect(root.querySelector('[part="session-tokens"]')).toHaveTextContent(/^612 in · 184 out$/);
  },
};

export const LiteralDiffMarkers: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, choose, submit } = await fixture(canvasElement);
    host.repoHost.getDiff = fn(host.repoHost.getDiff);
    host.chatHost.getSession = async () => ({
      session: storySessions[0],
      messages: [
        storyMessages[0],
        { ...storyMessages[1], toolEvents: [], content: "**Example** [[diff]]" },
      ],
    });
    host.chatHost.sendMessage = async function* () {
      yield chunk.token("Try `[[diff path=README.md]]`.");
      yield chunk.done({
        sessionId: storySessions[0].id,
        userMessageId: "follow-up",
        assistantMessageId: "reply",
        tokenCountIn: 1,
        tokenCountOut: 1,
        model: "garden",
        error: "",
      });
    };
    const rendered = (index: number) => root.querySelector("cw-message-list")?.turns[index]?.html;
    choose(0);
    // The first reply also loads the lazy Markdown renderer.
    await waitFor(() => expect(rendered(1)).toContain("<strong>Example</strong>"), {
      timeout: 5000,
    });
    expect(host.repoHost.getDiff).not.toHaveBeenCalled();
    expect(rendered(1)).toContain("[[diff]]");
    await submit("How do I specify a path?");
    await waitFor(() => expect(rendered(3)).toContain("<code>[[diff path=README.md]]</code>"));
    expect(host.repoHost.getDiff).not.toHaveBeenCalled();
  },
};

export const SystemNotice: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, choose, view } = await fixture(canvasElement);
    host.chatHost.getSession = async () => ({
      session: storySessions[0],
      messages: [storyMessages[0]],
    });
    choose(0);
    await waitFor(() => expect(root.querySelector("cw-message-list")?.turns.length).toBe(1));
    const list = root.querySelector("cw-message-list")!;
    list.dispatchEvent(
      new CustomEvent("gc:update-turns", {
        detail: {
          updater: (turns: Turn[]) => [
            ...turns,
            {
              id: "notice",
              role: MessageRole.SYSTEM,
              content: "Planting schedule unavailable.",
              error: "Offline",
            },
          ],
        },
      }),
    );
    await view.updateComplete;
    await list.updateComplete;
    host.chatHost.sendMessage = fn(host.chatHost.sendMessage);
    // Even an intent delivered independently of the visible buttons must not start a send.
    list.dispatchEvent(new CustomEvent("gc:retry", { detail: {} }));
    expect(host.chatHost.sendMessage).not.toHaveBeenCalled();
    expect(list.shadowRoot!.querySelector('[aria-label="Retry"]')).toBeNull();
    const notice = list.shadowRoot!.querySelectorAll("cw-chat-turn")[1];
    await notice.updateComplete;
    expect(notice.shadowRoot!.querySelector('[part="turn-label"]')?.textContent?.trim()).toBe(
      "system",
    );
  },
};

export const FailedHistory: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, choose, composer } = await fixture(canvasElement);
    const get = host.chatHost.getSession;
    host.chatHost.getSession = async () => ({ session: storySessions[1], messages: storyMessages });
    choose(0);
    await waitFor(() =>
      expect(root.querySelector("[role=alert]")?.textContent).toContain("Unexpected conversation"),
    );
    expect(composer.inert).toBe(true);
    expect(root.querySelector("cw-message-list")).toBeNull();
    host.chatHost.getSession = get;
    root.querySelector<HTMLButtonElement>(".retry-btn")!.click();
    await waitFor(() =>
      expect(root.querySelector("cw-message-list")?.turns).toHaveLength(storyMessages.length),
    );
    expect(composer.inert).toBe(false);
  },
};

export const Reconnect: Story = {
  play: async ({ canvasElement }) => {
    const { host, view, root, choose } = await fixture(canvasElement);
    const old = Promise.withResolvers<Awaited<ReturnType<ChatHost["getSession"]>>>();
    host.chatHost.getSession = () => old.promise;
    choose(0);
    const parent = view.parentElement!;
    view.remove();
    parent.append(view);
    await waitFor(() => expect(root.querySelector("cw-session-sidebar")?.selected).toBe(""));
    old.resolve({ session: storySessions[0], messages: storyMessages });
    await old.promise;
    await view.updateComplete;
    expect(root.querySelector("cw-message-list")).toBeNull();
    expect(root.querySelector("cw-session-sidebar")?.sessions).toHaveLength(3);
  },
};

export const ReplaceHost: Story = {
  play: async ({ canvasElement }) => {
    const { host, view, root, choose } = await fixture(canvasElement);
    const old = Promise.withResolvers<Awaited<ReturnType<ChatHost["getSession"]>>>();
    host.chatHost.getSession = () => old.promise;
    choose(0);
    const replacement = createStoryChatHost({ sessions: [] });
    host.chatHost = replacement;
    await host.updateComplete;
    await waitFor(() => expect(root.querySelector("cw-session-sidebar")?.sessions).toHaveLength(0));
    old.reject(new Error("Expired host"));
    await old.promise.catch(() => {});
    await view.updateComplete;
    expect(root.querySelector("cw-composer")!.errorMsg).toBe("");
    expect(root.querySelector("cw-message-list")).toBeNull();
  },
};
