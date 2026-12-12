import { afterEach, expect, test } from "bun:test";
import { CwAnnotationProvenance, type AnnotationProvenanceItem } from "./annotation-provenance.js";

afterEach(() => document.body.replaceChildren());

const annotation: AnnotationProvenanceItem["annotation"] = {
  revision: 2,
  createdAt: "2026-04-18T12:00:00Z",
  target: {
    path: "garden.md",
    commit: "a".repeat(40),
    startLine: 5,
    endLine: 6,
    whitespace: "exact",
  },
};

test("a target alone requires neither a projection, attribution nor a body", async () => {
  const source = new CwAnnotationProvenance();
  document.body.append(source);
  source.item = { annotation };
  await source.updateComplete;
  const root = source.shadowRoot!;
  expect(root.textContent).toContain("No placement supplied.");
  expect(root.textContent).toContain("Original aaaaaaaaaaaa · lines 5–6");
  expect(root.textContent).toContain("revision 2");
  expect(root.querySelector("details, [part=body], [part=header], button, textarea")).toBeNull();
  source.item = undefined;
  await source.updateComplete;
  expect(root.querySelector("[part=provenance]")).toBeNull();
});

test("current coordinates require a match and never replace the recorded range", async () => {
  const source = new CwAnnotationProvenance();
  document.body.append(source);
  for (const status of ["unchanged", "moved", "stale", "unplaced"] as const) {
    const moved = status === "moved";
    source.item = {
      annotation,
      placement: {
        status,
        ref: "WORKTREE",
        path: moved ? "other.md" : "garden.md",
        startLine: moved ? 9 : 5,
        endLine: moved ? 10 : 6,
      },
    };
    await source.updateComplete;
    const root = source.shadowRoot!;
    expect(root.querySelector("[part=provenance]")!.textContent).toContain("garden.md");
    const placement = root.querySelector("[part=placement]")!.textContent!;
    expect(placement).toContain("Viewed at WORKTREE");
    if (moved) expect(placement).toContain("Current other.md · lines 9–10");
    else if (status === "unchanged") expect(placement).toContain("Current garden.md · lines 5–6");
    else expect(placement).not.toContain("Current ");
  }
});

test("quote and diagnostic are literal; replacing an item closes its quote", async () => {
  const source = new CwAnnotationProvenance();
  document.body.append(source);
  const item: AnnotationProvenanceItem = {
    annotation: {
      ...annotation,
      target: { ...annotation.target, quote: { exact: "<b>source</b>" } },
    },
    placement: { ref: "b".repeat(40), status: "stale", reason: "<em>recheck</em>" },
  };
  source.item = item;
  await source.updateComplete;
  const root = source.shadowRoot!;
  expect(root.querySelector("b,em")).toBeNull();
  expect(root.textContent).toContain("<em>recheck</em>");
  expect(root.querySelector("pre")!.textContent).toBe("<b>source</b>");
  root.querySelector("details")!.open = true;
  source.item = { ...item };
  await source.updateComplete;
  expect(root.querySelector("details")!.open).toBe(false);
});
