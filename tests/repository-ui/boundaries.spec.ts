import { test, expect } from "playwright/test";

test.beforeEach(async ({ page }) => {
  await page.goto("/examples/repository-ui/");
  await page.waitForFunction(() => (window as any).fixtureReady);
});

test("host selection reveals the full tab without moving focus or scrolling ancestors", async ({
  page,
}) => {
  for (const dir of ["ltr", "rtl"]) {
    const result = await page.evaluate(async (dir) => {
      const tabs = (window as any).fixture.tabs;
      const opener = document.createElement("button");
      const parent = document.createElement("div");
      parent.style.cssText = "width:240px;height:80px;overflow:auto";
      tabs.style.marginTop = "200px";
      tabs.dir = dir;
      parent.append(tabs);
      document.body.append(opener, parent);
      opener.focus({ preventScroll: true });
      const events: string[] = [];
      tabs.addEventListener("cw:file-tabs-change", () => events.push("change"));
      const visible = () => {
        const strip = tabs.shadowRoot.querySelector('[part="tablist"]').getBoundingClientRect();
        const cell = tabs.shadowRoot.querySelector('[part~="active"]').getBoundingClientRect();
        return cell.left >= strip.left - 1 && cell.right <= strip.right + 1;
      };
      const added = { id: "extra", label: "extra.ts", description: "src/extra.ts" };
      tabs.tabs = [...tabs.tabs.filter((t: { id: string }) => t.id !== added.id), added];
      tabs.activeId = added.id;
      await tabs.updateComplete;
      const last = visible();
      tabs.activeId = tabs.tabs[0].id;
      await tabs.updateComplete;
      return {
        last,
        first: visible(),
        scroll: parent.scrollTop,
        focused: document.activeElement === opener,
        events,
      };
    }, dir);
    expect(result, dir).toEqual({ last: true, first: true, scroll: 0, focused: true, events: [] });
  }
});

test("tablist owns only selections while file actions remain separately accessible", async ({
  page,
}) => {
  const tabs = page.locator("cw-file-tabs");
  const tablist = tabs.getByRole("tablist", { name: "Open files", exact: true });
  const actions = tabs.getByRole("group", { name: "File actions", exact: true });
  await expect(tablist.getByRole("tab")).toHaveCount(4);
  await expect(tablist.locator('button:not([role="tab"])')).toHaveCount(0);
  await expect(tablist.getByRole("group")).toHaveCount(0);
  await expect(actions.getByRole("button", { name: /^Close / })).toHaveCount(4);
  await expect(actions.getByRole("button", { name: /^Move / })).toHaveCount(4);
  await expect(actions.locator(".file-tab, [data-file-tab-id]")).toHaveCount(0);
  expect(
    await tabs.locator(".file-tab").evaluateAll((cells) =>
      cells.map((cell) => ({
        id: cell.getAttribute("data-file-tab-id"),
        tabs: cell.querySelectorAll('[role="tab"]').length,
      })),
    ),
  ).toEqual([
    { id: "snapshot-001:README.md", tabs: 1 },
    { id: "snapshot-001:src/index.ts", tabs: 1 },
    { id: "snapshot-001:src/components/reader.ts", tabs: 1 },
    { id: "snapshot-001:tests/reader.test.ts", tabs: 1 },
  ]);
  const selected = tablist.getByRole("tab", { selected: true });
  await expect(selected).toHaveAttribute("aria-controls", "file-tab-panel");
  await expect(tabs.getByRole("tabpanel")).toHaveAttribute(
    "aria-labelledby",
    (await selected.getAttribute("id"))!,
  );
});

test("native Tab reaches the selected file's close button and keyboard close retains focus", async ({
  page,
}) => {
  const tabs = page.locator("cw-file-tabs");
  const selected = tabs.getByRole("tab", { selected: true });
  const actions = tabs.getByRole("group", { name: "File actions", exact: true });
  await selected.focus();
  await page.keyboard.press("End");
  await expect(selected).toHaveAccessibleName("tests/reader.test.ts");
  for (let remaining = 3; remaining >= 0; remaining--) {
    await expect(selected).toBeFocused();
    const description = await selected.getAttribute("aria-label");
    await page.keyboard.press("Tab");
    await expect(
      actions.getByRole("button", { name: `Close ${description}`, exact: true }),
    ).toBeFocused();
    await page.keyboard.press(remaining % 2 === 0 ? "Space" : "Enter");
    await expect(tabs.getByRole("tab")).toHaveCount(remaining);
    if (remaining > 0) await expect(selected).toBeFocused();
    else await expect(tabs).toBeFocused();
  }
});

for (const key of ["Delete", "Enter"] as const) {
  test(`tab close (${key}) never steals focus already moved by a host handler`, async ({
    page,
  }) => {
    await page.evaluate(() => {
      const f = (window as any).fixture;
      f.tabs.addEventListener("cw:file-tabs-change", (event: any) => {
        if (event.detail.action === "close")
          document.querySelector<HTMLButtonElement>("#find")!.focus();
      });
    });
    await page.locator("cw-file-tabs").getByRole("tab").first().focus();
    if (key === "Enter") {
      await page.keyboard.press("Tab");
      await expect(
        page.locator("cw-file-tabs").getByRole("button", { name: "Close README.md", exact: true }),
      ).toBeFocused();
    }
    await page.keyboard.press(key);
    await expect(page.locator("cw-file-tabs").getByRole("tab")).toHaveCount(3);
    await page.evaluate(
      () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve())),
    );
    await expect(page.getByRole("button", { name: "Find file", exact: true })).toBeFocused();
  });
}

test("tree header replacement preserves disclosures and disables the old refresh control", async ({
  page,
}) => {
  const tree = page.locator("cw-repository-tree");
  const refresh = tree.getByRole("button", { name: "Refresh listing" });
  const child = tree.getByRole("button", { name: "index.ts" });
  await expect(refresh).toBeVisible();
  for (const part of ["header", "heading", "scope", "refresh"]) {
    await expect(tree.locator(`[part~="${part}"]`)).toBeVisible();
  }
  await tree.locator("summary").first().press("Enter");
  await expect(child).toBeVisible();
  await page.evaluate(async () => {
    const { tree } = (window as any).fixture;
    const fallback = tree.shadowRoot.querySelector("header button");
    const reload = document.createElement("button");
    reload.slot = "header";
    reload.textContent = "Reload files";
    reload.onclick = () => tree.refresh();
    tree.append(reload);
    fallback.click();
    tree.showHeader = false;
    await tree.updateComplete;
    tree.showHeader = true;
    await tree.updateComplete;
    fallback.click();
  });
  const reload = tree.getByRole("button", { name: "Reload files" });
  await expect(reload).toBeVisible();
  await expect(refresh).toHaveCount(0);
  await expect(child).toBeVisible();
  await reload.press("Space");
  await expect(child).toHaveCount(0);
  await expect(tree.getByRole("button", { name: "README.md" })).toBeVisible();
  await tree.locator("summary").first().press("Space");
  await expect(child).toBeVisible();
  await page.evaluate(() => {
    const { tree } = (window as any).fixture;
    const fallback = tree.shadowRoot.querySelector("header button");
    tree.replaceChildren();
    tree.showHeader = false;
    fallback.click();
  });
  await expect(refresh).toHaveCount(0);
  await expect(child).toBeVisible();
  await expect(tree.getByRole("navigation", { name: "Repository files" })).toBeVisible();
  await page.evaluate(() => {
    (window as any).fixture.tree.showHeader = true;
  });
  await expect(refresh).toBeVisible();
});

test("tree listing feedback and retry work without a header", async ({ page }) => {
  const tree = page.locator("cw-repository-tree");
  await page.evaluate(() => {
    const { tree } = (window as any).fixture;
    tree.showHeader = false;
    let first = true;
    tree.client = {
      async children({ ref }: { ref: string }) {
        if (first) {
          first = false;
          throw new Error("Listing unavailable");
        }
        return { ref, entries: [], truncated: true, incomplete: true };
      },
    };
  });
  await expect(tree.getByRole("alert")).toContainText("Listing unavailable");
  await expect(tree.getByRole("button")).toHaveCount(1);
  await expect(tree.locator('[part="retry"]')).toBeVisible();
  await tree.getByRole("button", { name: "Retry listing" }).press("Enter");
  await expect(tree.locator('[part="notice"]')).toContainText("listing truncated");
  await expect(tree.locator('[part="notice"]')).toContainText("may be incomplete");
  await expect(tree.getByRole("button")).toHaveCount(0);
});

test("tree refresh cannot read a replacement scope or client before it renders", async ({
  page,
}) => {
  for (const change of ["scope", "client"]) {
    const result = await page.evaluate(async (change) => {
      const { tree, scope } = (window as any).fixture;
      const calls: string[] = [];
      const client = (name: string) => ({
        async children({ ref }: { ref: string }) {
          calls.push(name + ":" + ref);
          return { ref, entries: [], truncated: false, incomplete: false };
        },
      });
      tree.scope = scope;
      tree.client = client("first");
      await tree.updateComplete;
      calls.length = 0;
      const refresh = () => tree.shadowRoot.querySelector("header button").click();
      if (change === "scope") tree.scope = { ...scope, ref: "snapshot-002" };
      else tree.client = client("second");
      refresh();
      const beforeRender = calls.length;
      await tree.updateComplete;
      const afterRender = [...calls];
      refresh();
      return { beforeRender, afterRender, afterClick: calls };
    }, change);
    const expected = change === "scope" ? "first:snapshot-002" : "second:snapshot-001";
    expect(result, change).toEqual({
      beforeRender: 0,
      afterRender: [expected],
      afterClick: [expected, expected],
    });
  }
});

test("same-path directory in another immutable scope never inherits native disclosure state", async ({
  page,
}) => {
  const tree = page.locator("cw-repository-tree");
  await tree.locator("summary").first().click();
  await expect(tree.getByRole("button", { name: "index.ts", exact: true })).toBeVisible();
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.tree.scope = { ...f.scope, ref: "snapshot-002" };
  });
  await expect(tree.locator("summary")).toHaveCount(1);
  expect(
    await tree
      .locator("details")
      .first()
      .evaluate((element) => (element as HTMLDetailsElement).open),
  ).toBe(false);
  await expect(tree.getByRole("button", { name: "index.ts", exact: true })).toHaveCount(0);
  await tree.locator("summary").first().click();
  await expect(tree.getByRole("button", { name: "index.ts", exact: true })).toBeVisible();
  await tree.getByRole("button", { name: "index.ts", exact: true }).click();
  await expect(page.locator("#intent")).toContainText('"ref":"snapshot-002"');
});

test("total loaded tree rows are bounded across directories, not just per response", async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.calls = [];
    f.tree.client = {
      children: async (scope: any, path: string) => {
        f.calls.push(path);
        return {
          ref: scope.ref,
          truncated: false,
          incomplete: false,
          entries: Array.from({ length: 100 }, (_, i) => ({
            path: path ? `${path}/file-${i}` : `dir-${i}`,
            name: `${path ? "file" : "dir"}-${i}`,
            kind: path ? "file" : "directory",
          })),
        };
      },
    };
  });
  const tree = page.locator("cw-repository-tree");
  await expect(tree.locator("summary")).toHaveCount(100);
  for (let i = 0; i < 4; i++) {
    await tree.locator("summary").nth(i).click();
    await expect(tree.locator('[part="file"]')).toHaveCount((i + 1) * 100);
  }
  await tree.locator("summary").nth(4).click();
  await expect(tree).toContainText("Browser row limit reached. Additional entries are not shown.");
  expect(await page.evaluate(() => (window as any).fixture.calls.length)).toBe(5);
});

test("tree depth is bounded and disconnect ignores late children before reconnecting", async ({
  page,
}) => {
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.calls = [];
    f.tree.client = {
      children: async (scope: any, path: string) => {
        f.calls.push(path);
        return {
          ref: scope.ref,
          entries: [{ path: path ? `${path}/d` : "d", name: "d", kind: "directory" }],
          truncated: false,
          incomplete: false,
        };
      },
    };
  });
  const tree = page.locator("cw-repository-tree");
  for (let i = 0; i < 12; i++) {
    await expect(tree.locator("summary")).toHaveCount(i + 1);
    await tree.locator("summary").nth(i).click();
  }
  await expect(tree).toContainText("Depth limit reached");
  expect(await page.evaluate(() => (window as any).fixture.calls.length)).toBe(12);
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.pending = [];
    f.tree.client = {
      children: (scope: any) => new Promise((resolve) => f.pending.push({ scope, resolve })),
    };
  });
  await page.waitForFunction(() => (window as any).fixture.pending.length === 1);
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.tree.remove();
    document.querySelector("#tree-card")!.append(f.tree);
  });
  await page.waitForFunction(() => (window as any).fixture.pending.length === 2);
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.pending[0].resolve({
      ref: f.scope.ref,
      entries: [{ path: "late", name: "late", kind: "file" }],
      truncated: false,
      incomplete: false,
    });
    f.pending[1].resolve({ ref: f.scope.ref, entries: [], truncated: false, incomplete: false });
  });
  await expect(tree).toContainText("Empty directory");
  await expect(tree.locator('[part="file"]')).toHaveCount(0);
});

test("preview cache eviction cannot be undone by an ignored abort and saved scroll is immutable", async ({
  page,
}) => {
  expect(
    await page.evaluate(async () => {
      const f = (window as any).fixture;
      let finish: any,
        aborted = false,
        requestedBudget: number | undefined;
      const controller = new f.ui.SourcePreviewController({
        preview: (file: any, options: any) => {
          requestedBudget = options.maxBytes;
          const result = {
            ref: file.ref,
            path: file.path,
            content: "text",
            binary: false,
            truncated: false,
          };
          if (file.path !== "pending") return Promise.resolve(result);
          options.signal.addEventListener("abort", () => {
            aborted = true;
          });
          return new Promise((resolve) => {
            finish = () => resolve(result);
          });
        },
      });
      const pending = controller.open("oldest", { ...f.scope, path: "pending" });
      for (let i = 0; i < 20; i++)
        await controller.open(String(i), { ...f.scope, path: String(i) });
      const beforeScroll = controller.state;
      controller.rememberScroll(50);
      const afterScroll = controller.state;
      finish();
      await pending;
      controller.selectSurface("oldest");
      return {
        aborted,
        evicted: controller.state === null,
        requestedBudget,
        oldScroll: beforeScroll.scrollTop,
        newScroll: afterScroll.scrollTop,
        snapshot: Object.isFrozen(afterScroll) && beforeScroll !== afterScroll,
      };
    }),
  ).toEqual({
    aborted: true,
    evicted: true,
    requestedBudget: 262144,
    oldScroll: 0,
    newScroll: 50,
    snapshot: true,
  });
});

test("preview exposes the file identity and each action to document styles", async ({ page }) => {
  const view = page.locator("cw-source-preview");
  const parts = ["identity", "actions", "close", "refresh", "copy"];
  await page.addStyleTag({
    content: parts
      .map((part) => `cw-source-preview::part(${part}) { outline-offset: 7px; }`)
      .join("\n"),
  });
  for (const part of parts)
    await expect(view.locator(`[part~="${part}"]`)).toHaveCSS("outline-offset", "7px");
  await expect(view.locator('[part~="identity"]')).toContainText("src/index.ts");
  await expect(view.locator('[part~="actions"] button')).toHaveText(["Back", "Refresh", "Copy"]);
});

test("preview action changes fence clicks before rendering and preserve the current file", async ({
  page,
}) => {
  const view = page.locator("cw-source-preview");
  const actions = view.getByRole("group", { name: "Preview actions" });
  await expect(actions.getByRole("button")).toHaveCount(3);
  const calls = await page.evaluate(async () => {
    const { preview, controller } = (window as any).fixture;
    const calls: string[] = [];
    preview.addEventListener("cw:source-preview-close", () => calls.push("close"));
    controller.addEventListener("change", () => calls.push("read"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          calls.push("copy");
        },
      },
    });
    const old = [...preview.shadowRoot.querySelectorAll("button")];
    preview.actions = [];
    for (const button of old) button.click();
    await preview.updateComplete;
    preview.actions = undefined;
    for (const button of old) button.click();
    await preview.updateComplete;
    preview.actions = [];
    return calls;
  });
  expect(calls).toEqual([]);
  await expect(actions).toHaveCount(0);
  await expect(view.getByRole("document")).toBeVisible();
  await expect(view).toContainText("Preview truncated.");
  await expect(view).not.toContainText("Copy includes");
  await page.evaluate(() => {
    const { preview } = (window as any).fixture;
    preview.closeLabel = "Return to changes";
    preview.actions = ["close"];
  });
  const close = actions.getByRole("button", { name: "Return to changes" });
  await expect(actions.getByRole("button")).toHaveCount(1);
  await close.press("Enter");
  await expect(view).toContainText("Open a file");
});

test("removing copy clears feedback and ignores late clipboard results", async ({ page }) => {
  const view = page.locator("cw-source-preview");
  const copy = view.getByRole("button", { name: "Copy displayed preview" });
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.preview.actions = ["copy"];
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          if (f.hold)
            await new Promise((resolve) => {
              f.finish = resolve;
            });
        },
      },
    });
  });
  await expect(view.getByRole("button")).toHaveCount(1);
  await copy.click();
  await expect(view).toContainText("Copied displayed preview");
  await page.evaluate(() => {
    (window as any).fixture.hold = true;
  });
  await copy.click();
  await page.evaluate(async () => {
    const f = (window as any).fixture;
    f.preview.actions = ["refresh"];
    await f.preview.updateComplete;
    f.preview.actions = undefined;
    f.preview.closeLabel = " ";
    await f.preview.updateComplete;
    f.finish();
  });
  await expect(view.getByRole("button", { name: "Back" })).toBeVisible();
  await expect(view.getByRole("button")).toHaveCount(3);
  await expect(view.locator('[part="copy-status"]')).toBeEmpty();
});

test("preview binary/empty states and clipboard outcomes are explicit in the actual view", async ({
  page,
}) => {
  const preview = page.locator("cw-source-preview");
  await page.evaluate(async () => {
    const f = (window as any).fixture;
    f.controller.setClient({
      preview: async (file: any) => ({
        ...file,
        content: "",
        binary: file.path === "binary",
        truncated: false,
        size: 0,
      }),
    });
    await f.controller.open("a", { ...f.scope, path: "binary" });
  });
  await expect(preview).toContainText("Binary file. No text preview available.");
  await expect(preview.getByRole("document")).toHaveCount(0);
  await expect(preview.getByRole("button", { name: "Copy file contents" })).toBeDisabled();
  await page.evaluate(async () => {
    const f = (window as any).fixture;
    await f.controller.open("a", { ...f.scope, path: "empty" });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async () => {
          throw new Error("Fixture denied");
        },
      },
    });
  });
  await expect(preview).toContainText("Empty text preview.");
  await expect(preview.getByRole("document")).toHaveText("");
  await preview.getByRole("button", { name: "Copy file contents" }).click();
  await expect(preview.locator('[part="copy-status"]')).toHaveText("Copy unavailable");
  await page.evaluate(async () => {
    const f = (window as any).fixture;
    f.controller.setClient(f.previewClient);
    await f.controller.open("reader", { ...f.scope, path: "src/index.ts" });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          f.copied = text;
        },
      },
    });
  });
  await preview.getByRole("button", { name: "Copy displayed preview" }).click();
  await expect(preview.locator('[part="copy-status"]')).toHaveText("Copied displayed preview");
  expect(
    await page.evaluate(() => {
      const f = (window as any).fixture;
      return f.copied === f.source;
    }),
  ).toBe(true);
});

test("replacing a search client fences its pending success and error", async ({ page }) => {
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.pending = [];
    f.picker.client = {
      search: () => new Promise((resolve, reject) => f.pending.push({ resolve, reject })),
    };
    f.picker.open = true;
  });
  await page.waitForFunction(() => (window as any).fixture.pending.length === 1);
  await page.locator("cw-file-picker").getByRole("combobox").fill("next");
  await page.waitForFunction(() => (window as any).fixture.pending.length === 2);
  await page.evaluate(() => {
    const f = (window as any).fixture;
    f.picker.client = {
      search: async (scope: any) => ({
        ref: scope.ref,
        paths: ["replacement.txt"],
        truncated: false,
        incomplete: false,
      }),
    };
    f.pending[0].resolve({
      ref: f.scope.ref,
      paths: ["old.txt"],
      truncated: false,
      incomplete: false,
    });
    f.pending[1].reject(new Error("Obsolete transport failure"));
  });
  await expect(page.locator("cw-file-picker").getByRole("option")).toContainText("replacement.txt");
  await expect(page.locator("cw-file-picker").getByRole("alert")).toHaveCount(0);
});
