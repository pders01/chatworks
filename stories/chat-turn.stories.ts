import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect } from "storybook/test";
import { CwChatTurn } from "@jpahd/chatworks/chat-turn";
import { renderMarkdown } from "@jpahd/chatworks/markdown";
import { MessageRole, type Turn } from "@jpahd/chatworks/chat-types";

void CwChatTurn;

const assistantTurn: Turn = {
  id: "assistant-boundary",
  role: MessageRole.ASSISTANT,
  content: "Plant leafy greens first, then herbs once the weather warms up.",
  html: `<p>Plant <strong>leafy greens</strong> first, then herbs once the weather warms up.</p>
<ul><li>Water seedlings in the morning.</li><li>Rotate volunteer duties each week.</li></ul>`,
  model: "claude-sonnet-4",
  tokensIn: 1_284,
  tokensOut: 412,
  thinking: "Match each crop to its planting season.",
  tools: [
    {
      id: "check-boundary",
      name: "bash",
      argsJson: '{"path":"garden-plan.md"}',
      state: "done",
      content: "Checked the synthetic planting schedule",
    },
  ],
};

const meta = {
  title: "Chat/Turn",
  component: "cw-chat-turn",
  parameters: {
    docs: {
      description: {
        component:
          "One transport-free chat turn with caller-owned action/body slots and nested attachment, thinking, and tool primitives.",
      },
    },
  },
  args: {
    turn: assistantTurn,
  },
  render: (args: { turn: Turn }) => html`
    <div class="story-frame constrained centered">
      <div class="story-panel" style="width: 100%">
        <cw-chat-turn .turn=${args.turn}></cw-chat-turn>
      </div>
    </div>
  `,
} satisfies Meta<{ turn: Turn }>;

export default meta;
type Story = StoryObj<{ turn: Turn }>;

export const Readme: Story = {
  args: { turn: { id: "review-1", role: MessageRole.ASSISTANT, content: "The README changed." } },
  render: ({ turn }) => {
    const showDetails = (event: Event) => {
      const button = event.currentTarget as HTMLButtonElement;
      const message = button.closest("cw-chat-turn")!;
      message.turn = { ...turn, content: "README.md: one line added." };
      button.remove();
    };
    return html`<div class="story-frame constrained centered">
      <div class="story-panel" style="padding: 1rem">
        <cw-chat-turn .turn=${turn}>
          <button type="button" slot="actions" @click=${showDetails}>Show details</button>
        </cw-chat-turn>
      </div>
    </div>`;
  },
};

export const Assistant: Story = {
  play: async ({ canvasElement }) => {
    const message = canvasElement.querySelector("cw-chat-turn")!;
    await message.updateComplete;
    const root = message.shadowRoot!;
    expect(root.querySelector('[part="turn-model"]')).toHaveTextContent("claude-sonnet-4");
    expect(root.querySelector('[part="token-info"]')).toHaveTextContent(/^1,284 in · 412 out$/);
  },
};

export const NarrowCodeBlock: Story = {
  args: {
    turn: {
      id: "code",
      role: MessageRole.ASSISTANT,
      content: "~~~text\n[[diff path=docs/community-garden/planting-schedule.md]]\n~~~",
    },
  },
  render: ({ turn }) =>
    html`<cw-chat-turn style="max-inline-size: 16rem" .turn=${turn}></cw-chat-turn>`,
  play: async ({ canvasElement, args: { turn } }) => {
    const message = canvasElement.querySelector("cw-chat-turn")!;
    message.turn = { ...turn, html: await renderMarkdown(turn.content) };
    await message.updateComplete;
    const root = message.shadowRoot!;
    const pre = root.querySelector("pre")!;
    expect(pre.scrollWidth).toBeLessThanOrEqual(pre.clientWidth);
    const code = pre.getBoundingClientRect();
    const copy = root.querySelector(".copy-code")!.getBoundingClientRect();
    expect(copy.top >= code.bottom || copy.left >= code.right).toBe(true);
    expect(copy.right).toBeLessThanOrEqual(message.getBoundingClientRect().right);
  },
};

export const User: Story = {
  args: {
    turn: {
      id: "user-boundary",
      role: MessageRole.USER,
      content: "Review the proposed planting schedule.",
      attachments: [
        {
          filename: "planting-notes.md",
          mimeType: "text/markdown",
          size: 2_048,
          data: new Uint8Array(),
        },
      ],
    },
  },
};

export const LocalLookup: Story = {
  args: {
    turn: {
      id: "lookup",
      role: MessageRole.ASSISTANT,
      content: "Wait until the last frost has passed.",
    },
  },
  render: ({ turn }) => html`<div class="story-frame constrained centered">
    <article class="story-panel story-stack" style="max-width: 32rem; padding: 1rem">
      <cw-chat-turn
        .turn=${{
          id: "question",
          role: MessageRole.USER,
          content: "When can I move my tomatoes outside?",
        }}
      ></cw-chat-turn>
      <cw-chat-turn .turn=${turn}>
        <span slot="speaker">Garden index</span>
      </cw-chat-turn>
      <details open>
        <summary>Source: Planting guide, page 6</summary>
        <blockquote>Move tomatoes outdoors after the last frost.</blockquote>
      </details>
      <label>My note <input type="text" /></label>
    </article>
  </div>`,
  play: async ({ canvasElement }) => {
    const message = canvasElement.querySelectorAll("cw-chat-turn")[1];
    await message.updateComplete;
    const name = message.querySelector<HTMLElement>('[slot="speaker"]')!;
    expect(name.checkVisibility()).toBe(true);
    expect(name.assignedSlot?.name).toBe("speaker");
    expect(message.shadowRoot!.querySelector("article")?.getAttribute("part")).toBe(
      "turn assistant",
    );
    name.textContent = "Garden index · Community planting and harvesting guide";
    expect(message.scrollWidth).toBeLessThanOrEqual(message.clientWidth);
    name.textContent = "Garden index";
  },
};

export const WithCallerActions: Story = {
  play: async ({ canvasElement }) => {
    const message = canvasElement.querySelector("cw-chat-turn")!;
    await message.updateComplete;
    const label = message.shadowRoot!.querySelector('[part="turn-label"]')!.getBoundingClientRect();
    const actions = message
      .shadowRoot!.querySelector('[part="turn-actions"]')!
      .getBoundingClientRect();
    expect(actions.left >= label.right || actions.top >= label.bottom).toBe(true);
    const thinking = message.shadowRoot!.querySelector("cw-thinking-disclosure")!;
    expect(thinking.getBoundingClientRect().top).toBeGreaterThanOrEqual(actions.bottom);
  },
  render: (args) => html`
    <div class="story-frame constrained centered">
      <div class="story-panel" style="width: 100%; padding: 1rem">
        <cw-chat-turn .turn=${args.turn}>
          <button slot="actions" type="button">copy</button>
          <button slot="actions" type="button">regenerate</button>
        </cw-chat-turn>
      </div>
    </div>
  `,
};

export const Streaming: Story = {
  args: {
    turn: {
      ...assistantTurn,
      id: "assistant-streaming-turn",
      content: "Grouping the crops by planting season",
      html: undefined,
      streaming: true,
      thinking: "Reviewing the planting notes…",
      tools: [
        {
          id: "inspect-turn",
          name: "inspect",
          argsJson: '{"crop":"lettuce"}',
          state: "running",
        },
      ],
    },
  },
};
