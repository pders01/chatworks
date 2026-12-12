import { expect, test } from "bun:test";
import { SourcePreviewController, type SourcePreviewClient } from "./source-preview-controller.js";

const file = (path: string) => ({ repositoryId: "repo", ref: "snapshot", path });

function client(read: (path: string, signal: AbortSignal) => void): SourcePreviewClient {
  return {
    async preview({ ref, path }, { signal }) {
      read(path, signal);
      return { ref, path, content: path, binary: false, truncated: false };
    },
  };
}

test("a loading listener can withdraw the read before it reaches the client", async () => {
  for (const action of ["close", "dispose"] as const) {
    const reads: string[] = [];
    const previews = new SourcePreviewController(client((path) => reads.push(path)));
    previews.addEventListener("change", () => previews[action](), { once: true });
    await previews.open("main", file("old"));
    expect(reads).toEqual([]);
    expect(previews.state).toBeNull();
  }
});

test("closing an already closed surface does not trigger another change", async () => {
  const previews = new SourcePreviewController(client(() => {}));
  await previews.open("main", file("one"));
  let changes = 0;
  previews.addEventListener("change", () => {
    if (++changes === 1) previews.close();
  });
  previews.close();
  previews.close();
  expect(changes).toBe(1);
});

test("replacing a client in an abort listener never forwards the previous file", async () => {
  const reads: string[] = [];
  const replacement = client((path) => reads.push("new:" + path));
  const previews = new SourcePreviewController(
    client((path, signal) => {
      reads.push("old:" + path);
      signal.addEventListener("abort", () => previews.setClient(replacement), { once: true });
    }),
  );
  const first = previews.open("main", file("one"));
  await previews.open("main", file("two"));
  await first;
  expect(reads).toEqual(["old:one"]);
  expect(previews.state).toBeNull();
  await previews.open("main", file("three"));
  expect(reads).toEqual(["old:one", "new:three"]);
});

test("a surface reopened synchronously on abort survives close and client replacement", async () => {
  for (const action of ["close", "replace"] as const) {
    const reads: string[] = [];
    const replacement = client((path) => reads.push("new:" + path));
    let reopened: Promise<void> | undefined;
    const previews = new SourcePreviewController(
      client((path, signal) => {
        reads.push("old:" + path);
        if (path === "one")
          signal.addEventListener(
            "abort",
            () => {
              reopened = previews.open("main", file("two"));
            },
            { once: true },
          );
      }),
    );
    const first = previews.open("main", file("one"));
    if (action === "close") previews.close();
    else previews.setClient(replacement);
    await Promise.all([first, reopened]);
    expect(reads).toEqual(["old:one", action === "close" ? "old:two" : "new:two"]);
    expect(previews.state?.preview?.content).toBe("two");
  }
});
