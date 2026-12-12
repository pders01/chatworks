import { afterEach, describe, expect, test } from "bun:test";
import { GcMessageList } from "./message-list.js";
import { MessageRole, type Turn } from "../../lib/chat-types.js";

const completedPair: Turn[] = [
  {
    id: "user-1",
    role: MessageRole.USER,
    content: "Review the boundary.",
  },
  {
    id: "assistant-1",
    role: MessageRole.ASSISTANT,
    content: "The display boundary is coherent.",
  },
];

afterEach(() => {
  document.body.replaceChildren();
});

describe("cw-message-list chat-turn compatibility", () => {
  test("keeps action eligibility and editing state in the message list", async () => {
    const messages = new GcMessageList();
    messages.turns = completedPair;
    document.body.append(messages);
    await messages.updateComplete;

    const turns = messages.shadowRoot?.querySelectorAll<HTMLElement>("cw-chat-turn");
    expect(turns).toHaveLength(2);
    expect(turns?.[0]?.textContent).toContain("edit");
    expect(turns?.[0]?.textContent).toContain("copy");
    expect(turns?.[1]?.textContent).toContain("regenerate");

    const actionLabels = [...(turns?.[0]?.querySelectorAll<HTMLButtonElement>("button") ?? [])].map(
      (button) => button.textContent?.trim(),
    );
    expect(actionLabels).toContain("edit");
    [...(turns?.[0]?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
      .find((button) => button.textContent?.trim() === "edit")
      ?.click();
    await messages.updateComplete;

    const userTurn = messages.shadowRoot?.querySelector<HTMLElement>("cw-chat-turn");
    const editor = userTurn?.querySelector<HTMLTextAreaElement>("textarea");
    expect(editor?.value).toBe("Review the boundary.");
    expect(editor?.getAttribute("part")).toBe("edit-input");
    expect(messages.shadowRoot?.activeElement).toBe(editor);
    expect(editor?.getAttribute("aria-label")).toBe("Edit message");
  });

  test("preserves the historical edit-turn event payload", async () => {
    const messages = new GcMessageList();
    messages.turns = completedPair;
    document.body.append(messages);
    await messages.updateComplete;

    const userTurn = messages.shadowRoot?.querySelector<HTMLElement>("cw-chat-turn");
    [...(userTurn?.querySelectorAll<HTMLButtonElement>("button") ?? [])]
      .find((button) => button.textContent?.trim() === "edit")
      ?.click();
    await messages.updateComplete;

    let detail: { text: string; replaceFromMessageId: string; sliceAt: number } | undefined;
    messages.addEventListener("gc:edit-turn", (event) => {
      detail = event.detail;
    });
    const editor = userTurn?.querySelector<HTMLTextAreaElement>("textarea");
    if (editor) {
      editor.value = "Use the caller-owned body slot.";
      editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    }

    expect(detail).toEqual({
      text: "Use the caller-owned body slot.",
      replaceFromMessageId: "user-1",
      sliceAt: 0,
    });
  });

  test("only enabled actions can dispatch, including before a pending render", async () => {
    const list = new GcMessageList();
    list.turns = [completedPair[0], { ...completedPair[1], error: "failed" }];
    document.body.append(list);
    await list.updateComplete;
    const root = list.shadowRoot!;
    const calls: Event[] = [];
    for (const action of ["gc:regenerate", "gc:retry"])
      list.addEventListener(action, (e) => calls.push(e));
    const retry = root.querySelector<HTMLButtonElement>('[aria-label="Retry"]')!;
    const regenerate = root.querySelector<HTMLButtonElement>('[aria-label="Regenerate response"]')!;
    list.actions = ["copy"];
    retry.click();
    regenerate.click();
    await list.updateComplete;
    expect(root.querySelectorAll("button")).toHaveLength(2);
    list.actions = [];
    await list.updateComplete;
    expect(root.querySelectorAll("button")).toHaveLength(0);
    list.actions = undefined;
    await list.updateComplete;
    const stale = root.querySelector<HTMLButtonElement>('[aria-label="Retry"]')!;
    list.turns = completedPair;
    stale.click();
    expect(calls).toHaveLength(0);
  });

  test("a replacement pair with reused IDs cannot receive the previous edit", async () => {
    const list = new GcMessageList();
    list.turns = completedPair;
    document.body.append(list);
    await list.updateComplete;
    const root = list.shadowRoot!;
    root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!.click();
    await list.updateComplete;
    const input = root.querySelector("textarea")!;
    input.value = "Old draft";
    let edits = 0;
    list.addEventListener("gc:edit-turn", () => edits++);
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
    expect(edits).toBe(0);
    list.turns = completedPair.map((t) => ({ ...t }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
    await list.updateComplete;
    expect(edits).toBe(0);
    expect(root.querySelector("textarea")).toBeNull();
  });

  test("preserves retry and regeneration events", async () => {
    const messages = new GcMessageList();
    messages.turns = [completedPair[0]!, { ...completedPair[1]!, error: "Connection closed" }];
    document.body.append(messages);
    await messages.updateComplete;

    let retries = 0;
    let regenerations = 0;
    messages.addEventListener("gc:retry", () => {
      retries += 1;
    });
    messages.addEventListener("gc:regenerate", () => {
      regenerations += 1;
    });
    const assistant = messages.shadowRoot?.querySelectorAll<HTMLElement>("cw-chat-turn")[1];
    const buttons = assistant?.querySelectorAll<HTMLButtonElement>("button");
    [...(buttons ?? [])].find((button) => button.textContent?.trim() === "retry")?.click();
    [...(buttons ?? [])].find((button) => button.textContent?.trim() === "regenerate")?.click();

    expect(retries).toBe(1);
    expect(regenerations).toBe(1);
  });
});
