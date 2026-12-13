import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, fn, waitFor } from "storybook/test";
import { GcChatView } from "@jpahd/chatworks/chat-view";
import { createStoryChatHost, createStoryRepoHost } from "./support/story-host.js";
import "./support/story-host.js";

void GcChatView;

type ChatArgs = {
  repoId: string;
  composerPlaceholder: string;
};

const meta = {
  title: "Compositions/Chat view",
  component: "cw-chat-view",
  parameters: {
    docs: {
      description: {
        component:
          "Complete chat composition over injected host interfaces. Send a message in the canvas to exercise thinking, tool calls, token streaming, and session creation.",
      },
    },
  },
  args: {
    repoId: "storybook",
    composerPlaceholder: "Ask the assistant to compose a workflow…",
  },
  render: (args: ChatArgs) => html`
    <cw-story-host
      .chatHost=${createStoryChatHost(args.repoId ? {} : { sessions: [] })}
      .repoHost=${createStoryRepoHost()}
    >
      <div style="height: 820px; display: flex; overflow: hidden">
        <cw-chat-view
          .repoId=${args.repoId}
          .composerPlaceholder=${args.composerPlaceholder}
        ></cw-chat-view>
      </div>
    </cw-story-host>
  `,
} satisfies Meta<ChatArgs>;

export default meta;
type Story = StoryObj<ChatArgs>;

export const Interactive: Story = {};

export const CallerEmptyState: Story = {
  render: () => {
    const chat = createStoryChatHost();
    chat.summarizeActivity = fn(async () => ({ summary: "", suggestions: [] }));
    // A richer client may also expose Git reads. The empty state needs none of them.
    const read = fn(async () => {
      throw new Error("Unexpected repository read");
    });
    const repo = { listTree: read, getFilePreview: read, listCommits: read, listRepos: read };
    return html`<cw-story-host .chatHost=${chat} .repoHost=${repo}>
      <div style="height:680px;display:flex">
        <cw-chat-view .repoId=${"storybook"}>
          <p slot="empty-state">Choose a conversation or start a new one.</p>
        </cw-chat-view>
      </div>
    </cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const { chatHost, repoHost } = canvasElement.querySelector("cw-story-host")!;
    const view = canvasElement.querySelector<GcChatView>("cw-chat-view")!;
    const root = view.shadowRoot!;
    const message = view.querySelector("p")!;
    await waitFor(() => expect(message.checkVisibility()).toBe(true));
    const sidebar = root.querySelector("cw-session-sidebar")!;
    await sidebar.updateComplete;
    sidebar.shadowRoot!.querySelector<HTMLButtonElement>(".sess")!.click();
    await waitFor(() => expect(root.querySelector("cw-message-list")).not.toBeNull());
    expect(message.checkVisibility()).toBe(false);
    sidebar.shadowRoot!.querySelector<HTMLButtonElement>(".new")!.click();
    await waitFor(() => expect(message.checkVisibility()).toBe(true));
    expect(repoHost.listTree).not.toHaveBeenCalled();
    expect(chatHost.summarizeActivity).not.toHaveBeenCalled();
    message.remove();
    expect(root.querySelector('slot[name="empty-state"]')!.textContent).toBe("");
    view.append(message);
  },
};

export const NarrowPanel: Story = {
  render: () => html`<cw-story-host
    ><div style="width:min(100%,390px); height:680px; display:flex">
      <cw-chat-view .repoId=${"storybook"}></cw-chat-view></div
  ></cw-story-host>`,
  play: async ({ canvasElement }) => {
    const view = canvasElement.querySelector<GcChatView>("cw-chat-view")!;
    const root = view.shadowRoot!;
    await waitFor(() => expect(root.querySelector("cw-composer")).not.toBeNull());
    const toggle = root.querySelector<HTMLButtonElement>(".drawer-toggle")!;
    const sidebar = root.querySelector("cw-session-sidebar")!;
    const pane = root.querySelector<HTMLElement>(".pane")!;
    const composer = root.querySelector("cw-composer")!;
    expect(toggle.getBoundingClientRect().height).toBeGreaterThan(0);
    expect(toggle.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      composer.getBoundingClientRect().top,
    );
    expect(sidebar.getClientRects()).toHaveLength(0);
    toggle.click();
    await view.updateComplete;
    expect(pane.inert).toBe(true);
    expect(sidebar.shadowRoot!.activeElement?.classList.contains("new")).toBe(true);
    sidebar.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );
    await view.updateComplete;
    expect(root.activeElement).toBe(toggle);
    expect(pane.inert).toBe(false);
    toggle.click();
    await view.updateComplete;
    sidebar.shadowRoot!.querySelector<HTMLButtonElement>(".sess")!.click();
    await waitFor(() => expect(root.querySelector("cw-message-list")).not.toBeNull());
    expect(root.activeElement).toBe(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  },
};

export const Standalone: Story = {
  args: {
    repoId: "",
    composerPlaceholder: "Ask anything…",
  },
};
