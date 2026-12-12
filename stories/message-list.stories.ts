import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, userEvent } from "storybook/test";
import { GcMessageList } from "@jpahd/chatworks/message-list";
import { MessageRole, type Turn } from "@jpahd/chatworks/chat-types";

void GcMessageList;

const completedTurns: Turn[] = [
  {
    id: "user-workflow",
    role: MessageRole.USER,
    content: "Plan the first planting weekend for a small community garden.",
    attachments: [
      {
        filename: "garden-notes.md",
        mimeType: "text/markdown",
        size: 1_842,
        data: new Uint8Array(),
      },
    ],
  },
  {
    id: "assistant-workflow",
    role: MessageRole.ASSISTANT,
    content: "Start with soil preparation, planting, and a volunteer watering rota.",
    html: `<p>Start with <strong>soil preparation</strong>, planting, and a volunteer watering rota.</p>
<ul><li>Prepare the north bed.</li><li>Plant leafy greens.</li><li>Record the dates in <code>garden-plan.md</code>.</li></ul>`,
    model: "claude-sonnet-4",
    tokensIn: 1_284,
    tokensOut: 412,
    thinking: "Check the planting season before suggesting crops.",
    tools: [
      {
        id: "read-contract",
        name: "read",
        argsJson: '{"path":"docs/garden-plan.md"}',
        state: "done",
        content: "Loaded 148 lines",
        expanded: true,
      },
      {
        id: "check-types",
        name: "bash",
        argsJson: '{"season":"spring"}',
        state: "done",
        content: "Planting dates checked",
      },
    ],
  },
];

const meta = {
  title: "Chat/Message list",
  component: "cw-message-list",
  parameters: {
    docs: {
      description: {
        component:
          "Ordered user and assistant turns with markdown, thinking, tool activity, attachments, token metadata, retry, edit, copy, and streaming states.",
      },
    },
  },
  args: {
    turns: completedTurns,
    sending: false,
  },
  render: (args: { turns: Turn[]; sending: boolean }) => html`
    <div class="story-frame constrained">
      <div class="story-panel" style="height: 720px; display: flex">
        <cw-message-list
          .turns=${args.turns}
          .sending=${args.sending}
          style="display: flex; flex: 1; min-height: 0"
        ></cw-message-list>
      </div>
    </div>
  `,
} satisfies Meta<{ turns: Turn[]; sending: boolean }>;

export default meta;
type Story = StoryObj<{ turns: Turn[]; sending: boolean }>;

export const Completed: Story = {};

export const CallerCost: Story = {
  args: {
    turns: [
      { id: "question", role: MessageRole.USER, content: "When can I move my tomatoes outside?" },
      {
        id: "answer",
        role: MessageRole.ASSISTANT,
        content: "Wait until the last frost has passed.",
        tokensIn: 1284,
        tokensOut: 412,
        costLabel: "Estimated €0.009",
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    await list.updateComplete;
    const answer = list.shadowRoot!.querySelectorAll("cw-chat-turn")[1];
    await answer.updateComplete;
    const usage = () => answer.shadowRoot!.querySelector('[part="token-info"]');
    expect(usage()).toHaveTextContent(/^1,284 in · 412 out · Estimated €0.009$/);
    const original = list.turns;
    list.turns = [original[0], { ...original[1], costLabel: undefined }];
    await list.updateComplete;
    await answer.updateComplete;
    expect(usage()).toHaveTextContent(/^1,284 in · 412 out$/);
    list.turns = original;
    await list.updateComplete;
  },
};

export const NamedTranscript: Story = {
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="max-width:38rem">
      <cw-message-list
        label="Garden plan discussion"
        .turns=${[
          { id: "question", role: MessageRole.USER, content: "Which bed needs water?" },
          { id: "answer", role: MessageRole.ASSISTANT, content: "The north bed." },
        ]}
      ></cw-message-list>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    await list.updateComplete;
    const root = list.shadowRoot!;
    const log = root.querySelector('[role="log"]')!;
    expect(log).toHaveAccessibleName("Garden plan discussion");
    await userEvent.click(
      root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!,
    );
    const editor = root.querySelector("textarea")!;
    editor.value = "Which beds need water?";
    list.label = "Watering discussion";
    await list.updateComplete;
    expect(log).toHaveAccessibleName("Watering discussion");
    expect(root.activeElement).toBe(editor);
    expect(editor.value).toBe("Which beds need water?");
    await userEvent.keyboard("{Escape}");
  },
};

export const Archive: Story = {
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="max-width:38rem">
      <cw-message-list
        .turns=${[
          { id: "question", role: MessageRole.USER, content: "When should we plant the tomatoes?" },
          {
            id: "answer",
            role: MessageRole.ASSISTANT,
            content: "Wait until the last frost has passed.",
            tokensIn: 1_284,
            tokensOut: 412,
            costLabel: "Estimated €0.009",
          },
        ]}
        .actions=${["copy"]}
      ></cw-message-list>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    await list.updateComplete;
    const actions = [...list.shadowRoot!.querySelectorAll("button")].map((button) =>
      button.textContent?.trim(),
    );
    expect(actions).toEqual(["copy", "copy"]);
  },
};

export const EditMessage: Story = {
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    await list.updateComplete;
    const root = list.shadowRoot!;
    const edits: string[] = [];
    list.addEventListener("gc:edit-turn", (e) => edits.push(e.detail.text));
    await userEvent.click(
      root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!,
    );
    const input = root.querySelector("textarea")!;
    expect(root.activeElement).toBe(input);
    input.value = "Revised draft";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229 }));
    expect(edits).toHaveLength(0);
    await userEvent.keyboard("{Escape}");
    await list.updateComplete;
    expect(root.activeElement).toBe(root.querySelector('[aria-label="Edit message and resend"]'));
    await userEvent.click(
      root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!,
    );
    await list.updateComplete;
    expect(root.querySelector("textarea")!.value).toBe(completedTurns[0].content);
    expect(list.clientWidth).toBeLessThanOrEqual(list.parentElement!.clientWidth);
    const pane = root.querySelector(".messages")!;
    expect(pane.scrollWidth).toBeLessThanOrEqual(pane.clientWidth);
  },
};

export const UnchangedEdit: Story = {
  args: {
    turns: [{ ...completedTurns[0], content: "  Morning\r\n  Evening\n" }, completedTurns[1]],
  },
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    const edits: string[] = [];
    list.addEventListener("gc:edit-turn", (e) => edits.push(e.detail.text));
    await list.updateComplete;
    const root = list.shadowRoot!;
    const edit = () =>
      root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!;
    await userEvent.click(edit());
    await userEvent.click(root.querySelector<HTMLButtonElement>(".edit-actions .primary")!);
    await list.updateComplete;
    expect(edits).toEqual([]);
    expect(root.activeElement).toBe(edit());
    await userEvent.click(edit());
    const input = root.querySelector("textarea")!;
    expect(input.value).toBe("  Morning\n  Evening\n");
    input.value = "  Morning\n  Afternoon\n";
    await userEvent.keyboard("{Enter}");
    expect(edits).toEqual(["Morning\n  Afternoon"]);
  },
};

export const Streaming: Story = {
  args: {
    sending: true,
    turns: [
      ...completedTurns.slice(0, 1),
      {
        id: "assistant-streaming",
        role: MessageRole.ASSISTANT,
        content: "I’ll group the planting tasks by bed, then assign volunteer duties",
        model: "qwen3-coder",
        streaming: true,
        thinking: "Reviewing the seasonal planting dates…",
        tools: [
          {
            id: "inspect",
            name: "inspect_workflow",
            argsJson: '{"plan":"spring","scope":"garden"}',
            state: "running",
            expanded: true,
          },
        ],
      },
    ],
  },
};

export const InterruptedArchive: Story = {
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="max-width:38rem">
      <cw-message-list
        .actions=${[]}
        .turns=${[
          { id: "question", role: MessageRole.USER, content: "Which seeds can we start now?" },
          {
            id: "partial",
            role: MessageRole.ASSISTANT,
            content: "Start the peas outdoors and",
            error: "Connection lost",
          },
          { id: "follow-up", role: MessageRole.USER, content: "What about tomatoes?" },
          { id: "empty", role: MessageRole.ASSISTANT, content: "", error: "Connection lost" },
        ]}
      ></cw-message-list>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-message-list")!;
    await list.updateComplete;
    expect(list.shadowRoot!.querySelector("button")).toBeNull();
    const turns = list.shadowRoot!.querySelectorAll("cw-chat-turn");
    for (const reply of [turns[1], turns[3]]) {
      await reply.updateComplete;
      const article = reply.shadowRoot!.querySelector("article")!;
      expect(article).toHaveTextContent("Response incomplete.");
      expect(article).not.toHaveTextContent("Connection lost");
    }
    expect(turns[1].shadowRoot!.querySelector("article")).toHaveTextContent(
      "Start the peas outdoors and",
    );
  },
};

export const FailedTurn: Story = {
  args: {
    turns: [
      {
        id: "user-failed",
        role: MessageRole.USER,
        content: "Draft the planting rota.",
      },
      {
        id: "assistant-failed",
        role: MessageRole.ASSISTANT,
        content: "The assistant connection closed before the rota could be generated.",
        error: "Connection closed",
        model: "remote-model",
        tools: [
          {
            id: "board-write",
            name: "write_board",
            argsJson: '{"project":"community-garden"}',
            state: "error",
            content: "Connection closed",
            expanded: true,
          },
        ],
      },
    ],
  },
};
