import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, fn, waitFor } from "storybook/test";
import { html } from "lit";
import { GcChatView } from "@jpahd/chatworks/chat-view";
import { chunk } from "@jpahd/chatworks/chunk";
import { MessageRole, type Turn } from "@jpahd/chatworks/chat-types";
import type { ChatHost } from "@jpahd/chatworks/host";
import { createStoryChatHost, storyMessages, storySessions } from "./support/story-host.js";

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

async function remoteFixture(canvas: HTMLElement) {
  const fixtureState = await fixture(canvas);
  const { host, root } = fixtureState;
  const config = host.llmConfigHost;
  const get = config.getConfig;
  let url = "https://garden.example/v1";
  config.getConfig = async (req) => {
    const { entries } = await get(req);
    return { entries: entries.map((e) => (e.key === "LLM_BASE_URL" ? { ...e, value: url } : e)) };
  };
  const sent: string[] = [];
  host.chatHost.sendMessage = async function* ({ text, sessionId }) {
    sent.push(text);
    yield chunk.token("Ready.");
    yield chunk.done({
      sessionId: sessionId || "new",
      userMessageId: "u",
      assistantMessageId: "a",
      tokenCountIn: 1,
      tokenCountOut: 1,
      model: "garden",
      error: "",
    });
  };
  const confirmation = async () => {
    await waitFor(() => expect(root.querySelector(".presend-confirm")).not.toBeNull());
    return root.querySelector<HTMLButtonElement>(".presend-btn.confirm")!;
  };
  return {
    ...fixtureState,
    confirmation,
    sent,
    changeRoute: () => {
      url = "https://other.example/v1";
    },
  };
}

export const CheckBeforeSending: Story = {
  play: async ({ canvasElement }) => {
    const { view, root, composer, sent, submit, confirmation, changeRoute } =
      await remoteFixture(canvasElement);
    await submit("Start a plan");
    const old = await confirmation();
    const area = composer.shadowRoot!.querySelector("textarea")!;
    area.value = "Updated plan";
    area.dispatchEvent(new InputEvent("input", { bubbles: true }));
    old.click();
    await view.updateComplete;
    expect(root.querySelector(".presend-confirm")).toBeNull();
    expect(sent).toEqual([]);
    await submit("Updated plan");
    const changed = await confirmation();
    changeRoute();
    changed.click();
    await waitFor(() => expect(composer.errorMsg).toContain("destination changed"));
    expect(composer.draft.text).toBe("Updated plan");
    expect(sent).toEqual([]);
    await submit("Updated plan");
    const accepted = await confirmation();
    expect(root.querySelector(".presend-confirm")!.textContent).toContain("other.example");
    accepted.click();
    accepted.click();
    await waitFor(() => expect(sent).toEqual(["Updated plan"]));
    expect(composer.draft.text).toBe("");
  },
};

export const SessionBudget: Story = {
  play: async ({ canvasElement }) => {
    const { host, root, submit, confirmation, sent } = await remoteFixture(canvasElement);
    const config = host.llmConfigHost;
    const { providers } = await config.getProviderCatalog({});
    // Synthetic rates: one input and one output token cost $0.60 together.
    config.getProviderCatalog = async () => ({
      providers: providers.map((provider) => ({
        ...provider,
        models: provider.models.map((model) => ({
          ...model,
          costPer1mIn: 300_000,
          costPer1mOut: 300_000,
        })),
      })),
    });
    await submit("Plan");
    const approve = await confirmation();
    expect(sent).toEqual([]);
    expect(root.querySelector(".presend-meta")).toHaveTextContent("~$0.600");
    approve.click();
    await waitFor(() =>
      expect(root.querySelector('[part="session-tokens"]')).toHaveTextContent(/^1 in · 1 out$/),
    );
    await submit("Next");
    await confirmation();
    expect(root.querySelector(".presend-confirm")).toHaveTextContent("Session budget cap reached");
    expect(root.querySelector(".presend-meta")).toHaveTextContent("$1.200");
    expect(sent).toEqual(["Plan"]);
  },
};

export const CancelRegeneration: Story = {
  play: async ({ canvasElement }) => {
    const { view, root, composer, choose, confirmation, sent } = await remoteFixture(canvasElement);
    choose(0);
    await waitFor(() => expect(root.querySelector("cw-message-list")?.turns.length).toBe(2));
    const list = root.querySelector("cw-message-list")!;
    composer.setInput("Unrelated draft");
    const regenerate = () =>
      list
        .shadowRoot!.querySelector<HTMLButtonElement>('[aria-label="Regenerate response"]')!
        .click();
    regenerate();
    const stale = await confirmation();
    root.querySelector<HTMLButtonElement>(".presend-btn.cancel")!.click();
    stale.click();
    await view.updateComplete;
    expect(list.turns[1].content).toBe(storyMessages[1].content);
    expect(sent).toEqual([]);
    regenerate();
    (await confirmation()).click();
    await waitFor(() => expect(list.turns[1].content).toBe("Ready."));
    expect(list.turns).toHaveLength(2);
    expect(sent).toEqual([storyMessages[0].content]);
    expect(composer.draft.text).toBe("Unrelated draft");
  },
};

export const EditDuringLookup: Story = {
  play: async ({ canvasElement }) => {
    const { host, composer, submit, root, view } = await fixture(canvasElement);
    const get = host.llmConfigHost.getConfig;
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof get>>>();
    host.llmConfigHost.getConfig = () => pending.promise;
    let sent = false;
    const send = host.chatHost.sendMessage;
    host.chatHost.sendMessage = (...args) => {
      sent = true;
      return send(...args);
    };
    await submit("Old text");
    composer.setInput("Revised text");
    pending.resolve(await get({}));
    await pending.promise;
    await composer.updateComplete;
    await view.updateComplete;
    expect(composer.draft.text).toBe("Revised text");
    expect(sent).toBe(false);
    expect(root.querySelector("cw-message-list, .presend-confirm")).toBeNull();
  },
};

export const ReplaceConfiguration: Story = {
  play: async ({ canvasElement }) => {
    const { host, view, root, composer, submit, sent, confirmation } =
      await remoteFixture(canvasElement);
    await submit("Keep me");
    const stale = await confirmation();
    host.llmConfigHost = { ...host.llmConfigHost };
    stale.click();
    await host.updateComplete;
    await view.updateComplete;
    expect(root.querySelector(".presend-confirm")).toBeNull();
    expect(sent).toEqual([]);
    expect(composer.draft.text).toBe("Keep me");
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
    await waitFor(() => expect(rendered(1)).toContain("<strong>Example</strong>"));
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
    const get = host.llmConfigHost.getConfig;
    let lookups = 0;
    host.llmConfigHost.getConfig = (req) => {
      lookups++;
      return get(req);
    };
    // Even an intent delivered independently of the visible buttons must not start a send.
    list.dispatchEvent(new CustomEvent("gc:retry", { detail: {} }));
    expect(lookups).toBe(0);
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
