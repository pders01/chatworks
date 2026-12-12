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
