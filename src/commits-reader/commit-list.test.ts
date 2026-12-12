import { afterEach, expect, test } from "bun:test";
import { CwCommitList } from "./commit-list.js";

afterEach(() => document.body.replaceChildren());
const row = {
  sha: "a".repeat(40),
  message: "<b>literal</b>",
  authorName: "Mira",
  shortSha: "label",
};
test("clicks request the full ID from the rendered rows, not their labels", async () => {
  const host = document.createElement("section");
  const list = new CwCommitList();
  const requests: string[] = [];
  host.attachShadow({ mode: "open" }).append(list);
  host.addEventListener("cw:commit-select", (e) => requests.push(e.detail.sha));
  document.body.append(host);
  list.commits = Object.freeze([row]);
  await list.updateComplete;
  const root = list.shadowRoot!;
  const button = root.querySelector("button")!;
  expect(root.querySelector("b")).toBeNull();
  button.click();
  expect(requests).toEqual([row.sha]);
  expect(list.selected).toBe("");
  list.filter = "unmatched";
  button.click();
  await list.updateComplete;
  list.filter = "AAAA";
  await list.updateComplete;
  const stale = root.querySelector("button")!;
  list.commits = [{ ...row, sha: "b".repeat(64) }];
  stale.click();
  await list.updateComplete;
  stale.click();
  expect(requests).toHaveLength(1);
});

test("reject ambiguous identities and oversized graph input without partial rendering", async () => {
  const list = new CwCommitList();
  document.body.append(list);
  for (const commits of [
    [row, row],
    [{ ...row, sha: "main" }],
    [{ ...row, parentShas: ["abc"] }],
    [{ ...row, parentShas: Array(65).fill(row.sha) }],
    Array(401).fill(row),
  ]) {
    list.commits = commits;
    await list.updateComplete;
    expect(list.shadowRoot!.querySelector("[role=alert]")).not.toBeNull();
    expect(list.shadowRoot!.querySelector("ol")).toBeNull();
  }
  list.commits = [{ ...row, sha: "f".repeat(64) }];
  await list.updateComplete;
  expect(list.shadowRoot!.querySelector("button")).not.toBeNull();
});
