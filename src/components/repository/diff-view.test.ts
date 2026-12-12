import { afterEach, expect, test } from "bun:test";
import { plainCodeHtml, setSyntaxHighlighter } from "../../lib/highlight.js";
import { CwDiffView } from "./diff-view.js";

afterEach(() => {
  document.body.replaceChildren();
});

test("highlights only the latest patch on connection and reconnection", async () => {
  const calls: string[] = [];
  const reset = setSyntaxHighlighter((code, language) => {
    calls.push(code);
    return plainCodeHtml(code, language);
  });
  try {
    const diff = document.createElement("cw-diff-view");
    diff.rawDiff = "@@ -1 +1 @@\n-first\n+second\n";
    document.body.append(diff);
    diff.rawDiff = "@@ -1 +1 @@\n-second\n+third\n";
    await diff.updateComplete;
    expect(calls).toEqual([diff.rawDiff]);
    await settleDiff(diff, '[part="viewport"]');
    expect(diff.shadowRoot?.textContent).toContain("third");

    diff.remove();
    diff.rawDiff = "@@ -1 +1 @@\n-third\n+fourth\n";
    document.body.append(diff);
    await diff.updateComplete;
    expect(calls).toHaveLength(2);
    await settleDiff(diff, '[part="viewport"]');
    expect(diff.shadowRoot?.textContent).toContain("fourth");

    diff.rawDiff = "";
    await diff.updateComplete;
    expect(diff.shadowRoot?.querySelector('[part="empty"]')?.textContent).toBe("no changes");
  } finally {
    reset();
  }
});

test("split diff rows do not preserve Lit template indentation", async () => {
  const diff = new CwDiffView();
  diff.showMetadata = true;
  diff.split = true;
  diff.rawDiff = `diff --git a/file.ts b/file.ts
index 1111111..2222222 100644
--- a/file.ts
+++ b/file.ts
@@ -1 +1 @@
-old
+new
`;
  document.body.append(diff);

  await settleDiff(diff, ".side");
  const sides = diff.shadowRoot?.querySelectorAll<HTMLTableCellElement>(".side");

  expect(sides?.[0]?.textContent).toBe("diff --git a/file.ts b/file.ts");
  expect(sides?.[1]?.textContent).toBe("diff --git a/file.ts b/file.ts");
});

test("split hides only parsed headers, preserving mode changes and header-like edits", async () => {
  const diff = new CwDiffView();
  diff.split = true;
  diff.rawDiff = `diff --git a/file.ts b/file.ts
old mode 100644
new mode 100755
index 1111111..2222222
--- a/file.ts
+++ b/file.ts
@@ -1 +1 @@
--- not a file header
+++ not a file header
`;
  document.body.append(diff);
  await settleDiff(diff, ".side");
  const content = () => diff.shadowRoot!.textContent!;
  for (const header of ["diff --git", "index 1111111", "--- a/file.ts", "+++ b/file.ts"])
    expect(content()).not.toContain(header);
  for (const line of [
    "old mode 100644",
    "new mode 100755",
    "--- not a file header",
    "+++ not a file header",
  ])
    expect(content()).toContain(line);
  diff.showMetadata = true;
  await diff.updateComplete;
  expect(content()).toContain("index 1111111");
});

test("split falls back to escaped lines when a highlighter omits line wrappers", async () => {
  const reset = setSyntaxHighlighter(() => "<pre><code>no line mapping</code></pre>");
  try {
    const diff = new CwDiffView();
    diff.split = true;
    diff.rawDiff = "diff --git a/a b/a\n@@ -1 +1 @@\n-old\n+<button>new</button>\n";
    document.body.append(diff);
    await settleDiff(diff, ".side");
    expect(diff.shadowRoot!.querySelector("button")).toBeNull();
    expect(diff.shadowRoot!.querySelector(".addition")?.textContent).toBe("+<button>new</button>");
    expect(diff.shadowRoot!.textContent).not.toContain("diff --git");
  } finally {
    reset();
  }
});

test("split sides expose change kinds and filler cells as class/part tokens", async () => {
  const diff = new CwDiffView();
  diff.split = true;
  diff.rawDiff = `diff --git a/file.ts b/file.ts
index 1111111..2222222 100644
--- a/file.ts
+++ b/file.ts
@@ -1,3 +1,2 @@
 keep
-old
+new
+extra
`;
  document.body.append(diff);

  await settleDiff(diff, ".side");
  const sides = Array.from(diff.shadowRoot?.querySelectorAll<HTMLTableCellElement>(".side") ?? []);
  const byPart = (part: string) =>
    sides.filter((cell) => cell.getAttribute("part")?.split(" ").includes(part));

  // Context rows stay structural-only: `side old` / `side new`.
  expect(byPart("deletion")).toHaveLength(1);
  expect(byPart("addition")).toHaveLength(2);
  expect(byPart("filler")).toHaveLength(1);
  expect(byPart("deletion")[0]?.getAttribute("part")).toBe("side old deletion");
  expect(byPart("addition")[0]?.getAttribute("part")).toBe("side new addition");
  expect(byPart("filler")[0]?.getAttribute("part")).toBe("side old filler");
  expect(byPart("filler")[0]?.textContent).toBe("");
});

test("renders binary patches as an explicit non-text state", async () => {
  const diff = new CwDiffView();
  diff.split = true;
  diff.rawDiff = `diff --git a/image.png b/image.png
new file mode 100644
index 0000000..b128a92
Binary files /dev/null and b/image.png differ
`;
  document.body.append(diff);

  await settleDiff(diff, ".binary");

  expect(diff.shadowRoot?.querySelector(".binary")?.textContent).toContain("Binary file changed");
  expect(diff.shadowRoot?.querySelector(".binary")?.textContent).toContain(
    "No text preview is available",
  );
  expect(diff.shadowRoot?.querySelector("table")).toBeNull();
  expect(diff.shadowRoot?.textContent).not.toContain("Binary files /dev/null");
});

test("keeps textual files split when the same patch includes a binary file", async () => {
  const diff = new CwDiffView();
  diff.split = true;
  diff.rawDiff = `diff --git a/image.png b/image.png
new file mode 100644
index 0000000..b128a92
Binary files /dev/null and b/image.png differ
diff --git a/file.ts b/file.ts
index 1111111..2222222 100644
--- a/file.ts
+++ b/file.ts
@@ -1 +1 @@
-old
+new
`;
  document.body.append(diff);

  await settleDiff(diff, ".mixed-split table");

  expect(diff.shadowRoot?.querySelector(".binary")?.textContent).toContain("Binary file changed");
  expect(diff.shadowRoot?.querySelector(".mixed-split")?.getAttribute("part")).toContain("split");
  expect(diff.shadowRoot?.querySelector(".split-file")?.textContent).toContain("old");
  expect(diff.shadowRoot?.querySelector(".split-file")?.textContent).toContain("new");
  expect(diff.shadowRoot?.textContent).not.toContain("diff --git");
  expect(diff.shadowRoot?.textContent).not.toContain("index 1111111");
});

test("announces host-owned truncation independently of patch contents", async () => {
  const diff = new CwDiffView();
  diff.truncated = true;
  diff.rawDiff = "@@ -1 +1 @@\n-old\n+new\n";
  document.body.append(diff);

  await settleDiff(diff, ".truncated");

  expect(diff.shadowRoot?.querySelector(".truncated")?.getAttribute("role")).toBe("status");
  expect(diff.shadowRoot?.querySelector(".truncated")?.textContent).toContain(
    "Remaining changes are not shown",
  );
});

async function settleDiff(diff: CwDiffView, selector: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    await diff.updateComplete;
    if (diff.shadowRoot?.querySelector(selector)) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  throw new Error(`Diff view did not render ${selector}`);
}
