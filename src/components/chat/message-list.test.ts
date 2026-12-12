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
  test("names the log from the label attribute or property with a nonblank fallback", async () => {
    const list = new GcMessageList();
    document.body.append(list);
    await list.updateComplete;
    const log = list.shadowRoot!.querySelector('[role="log"]')!;
    expect(log.getAttribute("aria-label")).toBe("Chat messages");
    list.setAttribute("label", "File conversation");
    await list.updateComplete;
    expect(log.getAttribute("aria-label")).toBe("File conversation");
    list.label = "  Passage 3 discussion  ";
    await list.updateComplete;
    expect(log.getAttribute("aria-label")).toBe("Passage 3 discussion");
    list.label = "  ";
    await list.updateComplete;
    expect(log.getAttribute("aria-label")).toBe("Chat messages");
    list.removeAttribute("label");
    await list.updateComplete;
    expect(log.getAttribute("aria-label")).toBe("Chat messages");
    expect(list.shadowRoot!.querySelectorAll('[role="log"]')).toHaveLength(1);
  });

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

  test("accepting an unchanged draft with surrounding whitespace never resends", async () => {
    const list = new GcMessageList();
    const edits: string[] = [];
    list.addEventListener("gc:edit-turn", (e) => edits.push(e.detail.text));
    document.body.append(list);
    const root = list.shadowRoot!;
    for (const content of ["  Keep indentation\n", "\t  literal  ", "first\r\nsecond", "  "]) {
      list.turns = [{ ...completedPair[0], content }, completedPair[1]];
      await list.updateComplete;
      root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!.click();
      await list.updateComplete;
      root.querySelector("textarea")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      await list.updateComplete;
      expect(edits).toEqual([]);
      expect(root.activeElement).toBe(root.querySelector('[aria-label="Edit message and resend"]'));
      expect(list.turns[0].content).toBe(content);
    }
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

  test("restoring actions does not reactivate detached transcript controls", async () => {
    const list = new GcMessageList();
    list.turns = [completedPair[0], { ...completedPair[1], error: "failed" }];
    document.body.append(list);
    await list.updateComplete;
    const root = list.shadowRoot!;
    const calls: string[] = [];
    list.addEventListener("gc:retry", () => calls.push("retry"));
    list.addEventListener("gc:regenerate", () => calls.push("regenerate"));
    const old = [...root.querySelectorAll("button")];
    expect(old).toHaveLength(5);
    list.actions = [];
    await list.updateComplete;
    list.actions = undefined;
    await list.updateComplete;
    for (const button of old) {
      expect(button.isConnected).toBe(false);
      button.addEventListener("gc:toast", () => calls.push("clipboard"));
      button.click();
    }
    await list.updateComplete;
    expect(calls).toEqual([]);
    expect(root.querySelector("textarea")).toBeNull();
    root.querySelector<HTMLButtonElement>('[aria-label="Retry"]')!.click();
    expect(calls).toEqual(["retry"]);
  });

  for (const action of ["Enter", "Escape", "send", "cancel"]) {
    test(`obsolete ${action} cannot finish a reopened editor`, async () => {
      const list = new GcMessageList();
      list.turns = completedPair;
      document.body.append(list);
      await list.updateComplete;
      const root = list.shadowRoot!;
      const edits: string[] = [];
      list.addEventListener("gc:edit-turn", (e) => edits.push(e.detail.text));
      const open = async () => {
        root.querySelector<HTMLButtonElement>('[aria-label="Edit message and resend"]')!.click();
        await list.updateComplete;
        return root.querySelector("textarea")!;
      };
      const previous = await open();
      previous.value = "Discarded draft";
      const [cancel, send] = root.querySelectorAll<HTMLButtonElement>(".edit-actions button");
      cancel.click();
      await list.updateComplete;
      const current = await open();
      current.value = "Current draft";
      if (action === "send") send.click();
      else if (action === "cancel") cancel.click();
      else previous.dispatchEvent(new KeyboardEvent("keydown", { key: action }));
      await list.updateComplete;
      expect(edits).toEqual([]);
      expect(root.activeElement).toBe(current);
      current.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
      expect(edits).toEqual(["Current draft"]);
    });
  }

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

  test("only a failed final assistant reply to a user is retryable, even with local IDs", async () => {
    const list = new GcMessageList();
    document.body.append(list);
    const [user, assistant] = completedPair;
    const failure = { ...assistant, id: "local-reply", error: "Disconnected" };
    const retry = () => list.shadowRoot!.querySelector('[aria-label="Retry"]');
    for (const turns of [
      [user, { ...failure, role: MessageRole.SYSTEM }],
      [user, { ...failure, role: MessageRole.UNSPECIFIED }],
      [user, { ...failure, streaming: true }],
      [assistant, failure],
      [user, failure, { ...user, id: "next" }],
    ]) {
      list.turns = turns;
      await list.updateComplete;
      expect(retry()).toBeNull();
    }
    list.turns = [{ ...user, id: "local-question" }, failure];
    await list.updateComplete;
    expect(retry()).not.toBeNull();
    list.sending = true;
    await list.updateComplete;
    expect(retry()).toBeNull();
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
