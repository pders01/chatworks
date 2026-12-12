// Capture the compiled public components, not Storybook's navigation or controls.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const directory = "docs/site/src/assets/screenshots";
const reading = "repository-experimental-source-reading-";
const shots = [
  [
    "styling",
    "compositions-document-defaults--system",
    ".story-stack",
    "cw-annotation-card article",
  ],
  ["readme", "chat-turn--readme", ".story-panel", 'button:text-is("Show details")'],
  ["chat-turn", "chat-turn--with-caller-actions", ".story-panel", 'button:text-is("regenerate")'],
  [
    "exchange",
    "chat-turn--local-lookup",
    "article.story-panel",
    'cw-chat-turn [slot="speaker"]:text-is("Garden index")',
  ],
  [
    "sessions",
    "chat-session-sidebar--navigation-only",
    ".story-panel",
    "cw-session-sidebar li:nth-child(2) .sess[aria-current=true]",
  ],
  [
    "transcript",
    "chat-message-list--archive",
    ".story-panel",
    "cw-chat-turn[data-turn-id='answer'] [part='token-info']:has-text('Estimated €0.009')",
  ],
  ["message-input", "chat-message-input--text-only", "cw-message-input", "textarea"],
  ["composer", "chat-composer--embedded-controls", "cw-composer", 'button:text-is("steer")'],
  [
    "layout-preferences",
    "settings-layout-preferences--defaults",
    "cw-layout-preferences",
    "input#font-size",
  ],
  ["catalog", "settings-catalog--provider-and-model", ".story-panel", "cw-combobox input"],
  ["host-contract", "compositions-chat-view--interactive", "cw-chat-view", "cw-session-sidebar"],
  [
    "connection-wizard",
    "compositions-connection-wizard--models-discovered",
    "cw-connection-wizard",
    'p:text-is("Choose a model")',
  ],
  [
    "repository-ui",
    reading + "source-preview--loaded",
    "cw-source-preview",
    'code:has-text("<seedling>")',
  ],
  ["annotation-card", reading + "annotation-card--stale", "cw-annotation-card", ".placement.stale"],
  [
    "annotation-provenance",
    reading + "annotation-provenance--margin-note",
    "article.story-panel",
    "cw-annotation-provenance .placement.moved",
  ],
  [
    "source-annotations",
    reading + "source-annotations--loaded",
    "source-annotation-panel",
    'select:has(option:checked[value="invariant"])',
  ],
  ["commit-list", reading + "commit-list--merge", "cw-commit-list", "button[aria-pressed=true]"],
  [
    "commits-reader",
    reading + "commits-reader--selected",
    "portable-commits-reader",
    'button[aria-pressed=true]:text-is("Split")',
  ],
  [
    "command-palette",
    "workbench-command-palette--direct",
    "cw-command-palette .palette",
    '[role="option"]:only-child:has-text("watering schedule")',
  ],
  [
    "workbench",
    "compositions-extension-workbench--board-and-canvas",
    "cw-story-workbench",
    "cw-story-workflow-canvas",
  ],
];

await mkdir(directory, { recursive: true });
const server = await preview({
  configFile: false,
  envDir: false,
  build: { outDir: "storybook-static" },
  preview: { host: "127.0.0.1", port: 0 },
});
let browser;
try {
  browser = await chromium.launch();
  for (const colorScheme of ["light", "dark"]) {
    const page = await browser.newPage({
      colorScheme,
      reducedMotion: "reduce",
      timezoneId: "UTC",
      locale: "en-US",
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [name, id, selector, ready] of shots) {
      const url = new URL("iframe.html", server.resolvedUrls.local[0]);
      url.search = new URLSearchParams({
        viewMode: "story",
        id:
          name === "styling" && colorScheme === "dark"
            ? "compositions-document-defaults--dark"
            : id,
        globals: "colorScheme:" + colorScheme,
      });
      await page.setViewportSize({ width: name === "host-contract" ? 990 : 760, height: 980 });
      // Leave space for the complete patch, including both changed lines.
      if (name === "commits-reader") url.searchParams.set("args", "height:820");
      await page.goto(url.href);
      const target = page.locator(selector);
      // Wait for the story's interaction, not a fixed delay after navigation.
      await target.locator(ready).waitFor();
      assert.equal(await page.locator("html").getAttribute("data-color-scheme"), colorScheme);
      if (name === "host-contract") {
        await target.getByRole("button", { name: /^Plan a community garden/ }).click();
        await target.getByText("Group tasks by planting bed", { exact: false }).waitFor();
      }
      if (name === "commits-reader") {
        await target.getByRole("button", { name: "Unified" }).click();
        await target
          .locator("cw-diff-view")
          .getByText("new value", { exact: false })
          .first()
          .waitFor();
      }
      if (name === "workbench") {
        await target.getByRole("button", { name: "Board" }).click();
        await target.getByRole("heading", { name: "Community garden board" }).waitFor();
      }
      if (name === "source-annotations") {
        await target.getByText("Keep compute()", { exact: false }).waitFor();
      }
      await page.evaluate(() => document.fonts.ready);
      const path = `${directory}/${name}-${colorScheme}.png`;
      await target.screenshot({ path, animations: "disabled" });
      assert.deepEqual(errors, [], id);
      console.log(path);
    }
    await page.close();
  }
} finally {
  await browser?.close();
  await server.close();
}
