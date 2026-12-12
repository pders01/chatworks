import { afterEach, expect, test } from "bun:test";
import { GcSessionSidebar, type SessionSummary } from "./session-sidebar.js";

afterEach(() => document.body.replaceChildren());

function sidebar() {
  const box = new GcSessionSidebar<SessionSummary>();
  box.sessions = [
    { id: 'one"]', title: "One", pinned: false, messageCount: 3 },
    { id: "two", title: "Two", pinned: true, messageCount: 2 },
  ];
  document.body.append(box);
  return box;
}

test("New chat uses its own text and rows announce singular and plural message counts", async () => {
  const box = sidebar();
  box.sessions = [0, 1, 2].map((n) => ({
    id: String(n),
    title: "Count",
    messageCount: n,
    pinned: false,
  }));
  await box.updateComplete;
  const root = box.shadowRoot!;
  const create = root.querySelector(".new")!;
  expect(create.hasAttribute("aria-label")).toBe(false);
  expect(create.textContent).toContain("New chat");
  expect([...root.querySelectorAll(".sess")].map((row) => row.getAttribute("aria-label"))).toEqual([
    "Count 0 messages",
    "Count 1 message",
    "Count 2 messages",
  ]);
  expect([...root.querySelectorAll(".sess-meta")].map((n) => n.textContent)).toEqual([
    "0",
    "1",
    "2",
  ]);
});

test("partial labels update text and accessible names without resetting the search", async () => {
  const box = sidebar();
  box.labels = {
    heading: "<Threads>",
    filter: "Find a thread",
    empty: "No threads",
    noMatches: "Nothing matched",
    new: "New thread",
    messageCount: (n) => `${n} posts`,
  };
  await box.updateComplete;
  const root = box.shadowRoot!;
  const filter = root.querySelector<HTMLInputElement>(".session-filter")!;
  expect(root.querySelector(".sidebar-label")?.textContent?.trim()).toBe("<Threads>");
  expect(root.querySelector("threads")).toBeNull();
  expect(root.querySelector(".new")?.textContent).toContain("New thread");
  expect(root.querySelector(".sess")?.getAttribute("aria-label")).toBe("Two 2 posts");
  expect(filter.placeholder).toBe("Find a thread…");
  expect(filter.getAttribute("aria-label")).toBe("Find a thread");
  filter.value = "xyz";
  filter.dispatchEvent(new Event("input"));
  await box.updateComplete;
  expect(root.textContent).toContain("Nothing matched");
  box.labels = { heading: " ", filter: "", empty: "No threads" };
  await box.updateComplete;
  expect(root.textContent).toContain("No matching sessions");
  expect(root.querySelector(".sidebar-label")?.textContent?.trim()).toBe("Sessions");
  expect(filter.value).toBe("xyz");
  expect(filter.getAttribute("aria-label")).toBe("Filter sessions");
  box.sessions = [];
  await box.updateComplete;
  expect(root.textContent).toContain("No threads");
  box.labels = undefined;
  await box.updateComplete;
  expect(root.textContent).toContain("No sessions yet");
});

test("action labels follow the current pin, rename and confirmation states", async () => {
  const box = sidebar();
  box.mutations = { async pinSession() {}, async renameSession() {} };
  box.labels = {
    pin: "Keep thread",
    unpin: "Release thread",
    delete: "Remove thread",
    confirmDelete: "Confirm removal",
    rename: "Thread name",
  };
  await box.updateComplete;
  const root = box.shadowRoot!;
  const pins = root.querySelectorAll<HTMLButtonElement>(".sess-pin");
  expect(pins[0].getAttribute("aria-label")).toBe("Release thread");
  expect(pins[1].title).toBe("Keep thread");
  const del = root.querySelector<HTMLButtonElement>(".sess-delete")!;
  expect(del.getAttribute("aria-label")).toBe("Remove thread");
  del.click();
  await box.updateComplete;
  expect(del.getAttribute("aria-label")).toBe("Confirm removal");
  expect(del.title).toBe("Confirm removal");
  root.querySelector(".sess")!.dispatchEvent(new KeyboardEvent("keydown", { key: "F2" }));
  await box.updateComplete;
  expect(root.querySelector(".rename-input")?.getAttribute("aria-label")).toBe("Thread name");
});

test("navigation needs only summaries and the host acknowledges selection", async () => {
  const box = sidebar();
  box.actions = [];
  const selected: string[] = [];
  box.addEventListener("gc:select-session", (event) => selected.push(event.detail.sessionId));
  await box.updateComplete;
  const rows = box.shadowRoot!.querySelectorAll("button");
  expect(rows.length).toBe(2);
  rows[0].click();
  expect(selected).toEqual(["two"]);
  expect(box.selected).toBe("");
  expect(box.sessions[0].title).toBe("One");
  box.sessions = [];
  rows[1].click();
  expect(selected).toEqual(["two"]);
});

test("a host can reveal a newly selected row without moving focus or emitting a selection", async () => {
  const box = sidebar();
  const selected: string[] = [];
  box.addEventListener("gc:select-session", (e) => selected.push(e.detail.sessionId));
  await box.updateComplete;
  const root = box.shadowRoot!;
  const filter = root.querySelector<HTMLInputElement>(".session-filter")!;
  filter.focus();
  filter.value = "One";
  filter.dispatchEvent(new Event("input"));
  box.selected = "two";
  await box.updateComplete;
  expect(root.querySelector(".selected")).toBeNull();
  box.clearFilter();
  box.clearFilter();
  await box.updateComplete;
  expect(filter.value).toBe("");
  expect(root.activeElement).toBe(filter);
  expect(root.querySelector(".selected")?.textContent).toContain("Two");
  expect(box.selected).toBe("two");
  expect(selected).toEqual([]);
});

test("clearing during input also clears the native field before the next paint", async () => {
  const box = sidebar();
  await box.updateComplete;
  const filter = box.shadowRoot!.querySelector<HTMLInputElement>(".session-filter")!;
  filter.addEventListener("input", () => box.clearFilter());
  filter.value = "One";
  filter.dispatchEvent(new Event("input"));
  await box.updateComplete;
  expect(filter.value).toBe("");
  expect(box.shadowRoot!.querySelectorAll(".sess").length).toBe(2);
});

test("restoring actions does not reactivate detached buttons", async () => {
  const box = sidebar();
  const calls: string[] = [];
  box.mutations = {
    async pinSession() {
      calls.push("pin");
    },
  };
  box.addEventListener("gc:new-chat", () => calls.push("new"));
  box.addEventListener("gc:delete-session", () => calls.push("delete"));
  await box.updateComplete;
  const root = box.shadowRoot!;
  const buttons = [...root.querySelectorAll<HTMLButtonElement>(".new, .sess-pin, .sess-delete")];
  expect(buttons.length).toBe(5);
  box.actions = [];
  await box.updateComplete;
  box.actions = undefined;
  await box.updateComplete;
  for (const button of buttons) {
    expect(button.isConnected).toBe(false);
    button.click();
    button.click();
  }
  await box.updateComplete;
  expect(calls).toEqual([]);
  expect(root.querySelector(".confirming")).toBeNull();
});

test("clearing a filter does not reactivate a removed session row", async () => {
  const box = sidebar();
  const selections: string[] = [];
  box.addEventListener("gc:select-session", (e) => selections.push(e.detail.sessionId));
  box.mutations = { async renameSession() {} };
  await box.updateComplete;
  const root = box.shadowRoot!;
  const row = root.querySelector<HTMLButtonElement>(".sess")!;
  const filter = root.querySelector<HTMLInputElement>(".session-filter")!;
  for (const value of ["missing", ""]) {
    filter.value = value;
    filter.dispatchEvent(new Event("input"));
    await box.updateComplete;
  }
  row.click();
  row.dispatchEvent(new KeyboardEvent("keydown", { key: "F2" }));
  await box.updateComplete;
  expect(selections).toEqual([]);
  expect(root.querySelector(".rename-input")).toBeNull();
  root.querySelector<HTMLButtonElement>(".sess")!.click();
  expect(selections).toEqual(["two"]);
});

test("a discarded editor cannot finish a later rename of the same session", async () => {
  const box = sidebar();
  const writes: string[] = [];
  box.mutations = {
    async renameSession({ title }) {
      writes.push(title);
    },
  };
  await box.updateComplete;
  const root = box.shadowRoot!;
  const start = async () => {
    root.querySelector(".sess")!.dispatchEvent(new KeyboardEvent("keydown", { key: "F2" }));
    await box.updateComplete;
    return root.querySelector<HTMLInputElement>(".rename-input")!;
  };
  const old = await start();
  old.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
  await box.updateComplete;
  const current = await start();
  old.value = "obsolete";
  old.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  old.dispatchEvent(new Event("blur"));
  await box.updateComplete;
  expect(writes).toEqual([]);
  expect(root.activeElement).toBe(current);
  current.value = "current";
  current.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  expect(writes).toEqual(["current"]);
});

test("replacing a mutation client fences stale controls and a pending write", async () => {
  const box = sidebar();
  const task = Promise.withResolvers<void>();
  const writes: string[] = [];
  box.mutations = {
    pinSession: ({ sessionId }) => {
      writes.push(sessionId);
      return task.promise;
    },
  };
  let changes = 0;
  box.addEventListener("gc:sessions-changed", () => changes++);
  await box.updateComplete;
  const button = box.shadowRoot!.querySelector<HTMLButtonElement>(".sess-pin")!;
  button.click();
  box.mutations = null;
  button.click();
  task.resolve();
  await task.promise;
  await box.updateComplete;
  expect(writes).toEqual(["two"]);
  expect(changes).toBe(0);
  expect(box.shadowRoot!.querySelector(".sess-pin")).toBeNull();
});

test("confirmation does not carry over to another repository with matching IDs", async () => {
  const box = sidebar();
  let deletes = 0;
  box.addEventListener("gc:delete-session", () => deletes++);
  await box.updateComplete;
  const button = box.shadowRoot!.querySelector<HTMLButtonElement>(".sess-delete")!;
  button.click();
  box.repoId = "another";
  button.click();
  await box.updateComplete;
  button.click();
  expect(deletes).toBe(0);
  button.click();
  expect(deletes).toBe(1);
});

test("a rename outside the session button submits once and returns focus", async () => {
  const box = sidebar();
  const writes: string[] = [];
  box.mutations = {
    async renameSession({ sessionId, title }) {
      writes.push(sessionId + title);
    },
  };
  await box.updateComplete;
  const root = box.shadowRoot!;
  root.querySelectorAll(".sess")[1].dispatchEvent(new KeyboardEvent("keydown", { key: "F2" }));
  await box.updateComplete;
  const input = root.querySelector("input.rename-input") as HTMLInputElement;
  expect(input.closest("button")).toBeNull();
  expect(root.activeElement).toBe(input);
  input.value = "  New  ";
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", isComposing: true }));
  expect(writes).toEqual([]);
  input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }));
  input.blur();
  await box.updateComplete;
  expect(writes).toEqual(['one"]New']);
  expect(root.activeElement).toBe(root.querySelectorAll(".sess")[1]);
});
