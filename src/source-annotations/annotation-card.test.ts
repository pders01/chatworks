import { afterEach, test, expect } from "bun:test";
import { CwAnnotationCard, type AnnotationCardItem } from "./annotation-card.js";

afterEach(() => document.body.replaceChildren());
const item: AnnotationCardItem = {
  annotation: {
    id: "n",
    body: "<em>literal</em>",
    state: "open",
    category: "question",
    author: { name: "Noor", kind: "human" },
    createdAt: "2026-04-18T12:00:00Z",
    revision: 1,
    target: {
      commit: "a".repeat(40),
      path: "garden.md",
      startLine: 5,
      endLine: 5,
      whitespace: "exact",
      quote: { exact: "<script>unsent</script>" },
    },
  },
  placement: { ref: "WORKTREE", status: "moved", path: "other.md", startLine: 8, endLine: 8 },
};
test("distinguishes placement from the recorded target and renders both as literal text", async () => {
  const card = new CwAnnotationCard();
  document.body.append(card);
  card.item = item;
  await card.updateComplete;
  const root = card.shadowRoot!;
  expect(root.querySelector("script, em, button, textarea")).toBeNull();
  expect(root.querySelector("pre")!.textContent).toEqual(item.annotation.target.quote!.exact);
  expect(root.querySelector(".body")!.textContent).toEqual(item.annotation.body);
  expect(root.querySelector(".placement")!.textContent).toContain("Current other.md · lines 8–8");
  expect(root.querySelector(".placement")!.textContent).toContain("WORKTREE");
  expect(root.querySelector(".provenance")!.textContent).toContain(
    "Original aaaaaaaaaaaa · lines 5–5",
  );
});
test("a failed placement cannot turn leftover coordinates into a current range", async () => {
  const card = new CwAnnotationCard();
  document.body.append(card);
  for (const status of ["stale", "unplaced"] as const) {
    card.item = {
      ...item,
      placement: { ...item.placement!, status, reason: "Check the original." },
    };
    await card.updateComplete;
    const root = card.shadowRoot!;
    expect(root.querySelector(".placement")!.textContent).not.toContain("Current ");
    expect(root.querySelector(".placement")!.textContent).toContain("Check the original.");
    expect(root.querySelector(".provenance")!.textContent).toContain("lines 5–5");
  }
});

test("a matching status needs a path and an ordered, positive integer range", async () => {
  const card = new CwAnnotationCard();
  document.body.append(card);
  for (const invalid of [
    { path: "" },
    { startLine: 0 },
    { endLine: 7 },
    { endLine: 8.5 },
    { endLine: undefined },
  ]) {
    card.item = { ...item, placement: { ...item.placement!, ...invalid } };
    await card.updateComplete;
    expect(card.shadowRoot!.querySelector(".placement")!.textContent).not.toContain("Current ");
  }
});

test("a replacement collapses the quote and an omitted projection is never inferred", async () => {
  const card = new CwAnnotationCard();
  document.body.append(card);
  card.item = item;
  await card.updateComplete;
  const root = card.shadowRoot!;
  root.querySelector("details")!.open = true;
  card.item = { annotation: item.annotation };
  await card.updateComplete;
  expect(root.querySelector("details")!.open).toBe(false);
  expect(root.textContent).toContain("No placement supplied.");
  card.item = {
    annotation: { ...item.annotation, target: { ...item.annotation.target, quote: undefined } },
  };
  await card.updateComplete;
  expect(root.querySelector("details")).toBeNull();
  card.item = undefined;
  await card.updateComplete;
  expect(root.querySelector("article")).toBeNull();
});
