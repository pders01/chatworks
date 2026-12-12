import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, waitFor } from "storybook/test";
import { html } from "lit";
import { GcChatView } from "@jpahd/chatworks/chat-view";
import { chunk } from "@jpahd/chatworks/chunk";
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
