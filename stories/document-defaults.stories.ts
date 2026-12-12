import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect } from "storybook/test";
import { html } from "lit";
import { MessageRole } from "@jpahd/chatworks/chat-types";
import "@jpahd/chatworks/chat-turn";
import "@jpahd/chatworks/commit-list";
import "@jpahd/chatworks/file-tabs";
import "@jpahd/chatworks/annotation-card";
import type { AnnotationCardItem } from "@jpahd/chatworks/annotation-card";
import "@jpahd/chatworks/message-input";
import "@jpahd/chatworks/workbench-switcher";
import "@jpahd/chatworks/layout-preferences";

const note: AnnotationCardItem = {
  annotation: {
    id: "rota",
    category: "question",
    state: "open",
    revision: 1,
    createdAt: "2026-04-18T12:00:00Z",
    author: { name: "Noor", kind: "human" },
    body: "Who waters the seedlings on weekdays?",
    target: {
      commit: "a".repeat(40),
      path: "notes.md",
      startLine: 1,
      endLine: 1,
      whitespace: "exact",
    },
  },
  placement: {
    status: "unchanged",
    ref: "a".repeat(40),
    path: "notes.md",
    startLine: 1,
    endLine: 1,
  },
};

// Only the enclosing document changes. No component selectors or theme tokens.
const documents = {
  browser: "font: initial; color-scheme: normal; color: CanvasText; background: Canvas",
  system: "font: 1rem/1.5 system-ui; color-scheme: light; color: CanvasText; background: Canvas",
  editorial:
    "font: 1.125rem/1.55 Georgia, serif; color-scheme: light; color: #302c25; background: #faf8f2; accent-color: #785638",
  dark: "font: 1rem/1.5 system-ui; color-scheme: dark; color: CanvasText; background: Canvas",
};
type Args = { preset: keyof typeof documents };
const meta = {
  title: "Compositions/Document defaults",
  render: ({ preset }: Args) => html` <main class="story-frame" style=${documents[preset]}>
    <div class="story-stack">
      <h1>Garden notes</h1>
      <cw-workbench-switcher
        label="Garden views"
        selected="notes"
        .views=${[
          { id: "notes", title: "Notes" },
          { id: "beds", title: "Beds" },
        ]}
        @cw:view-selected=${(e: HTMLElementEventMap["cw:view-selected"]) => {
          (e.currentTarget as HTMLElementTagNameMap["cw-workbench-switcher"]).selected =
            e.detail.id;
        }}
      ></cw-workbench-switcher>
      <cw-chat-turn
        .turn=${{ id: "q", role: MessageRole.USER, content: "Which beds need water?" }}
      ></cw-chat-turn>
      <cw-chat-turn
        .turn=${{
          id: "a",
          role: MessageRole.ASSISTANT,
          content: "Water the seedlings first.",
          model: "Garden",
        }}
      ></cw-chat-turn>
      <cw-commit-list
        .selected=${"a".repeat(40)}
        .commits=${[
          {
            sha: "a".repeat(40),
            message: "Update the watering rota",
            authorName: "Mira",
            parentShas: [],
          },
        ]}
      ></cw-commit-list>
      <cw-file-tabs
        .tabs=${[
          { id: "notes", label: "notes.md" },
          { id: "rota", label: "rota.md" },
        ]}
        @cw:file-tabs-change=${(event: HTMLElementEventMap["cw:file-tabs-change"]) => {
          const content = (event.currentTarget as HTMLElement).querySelector("p")!;
          content.textContent =
            event.detail.activeId === "notes"
              ? "Weekend volunteers check the beds at noon."
              : event.detail.activeId
                ? "Saturday: Mira. Sunday: Noor."
                : "No files open.";
        }}
      >
        <p>Weekend volunteers check the beds at noon.</p>
      </cw-file-tabs>
      <cw-annotation-card .item=${note}></cw-annotation-card>
      <cw-message-input></cw-message-input>
      <cw-layout-preferences></cw-layout-preferences>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const main = canvasElement.querySelector("main")!;
    const doc = getComputedStyle(main);
    const input = main.querySelector("cw-message-input")!;
    await input.updateComplete;
    for (const element of main.querySelectorAll<HTMLElement>(".story-stack > :not(h1)")) {
      const style = getComputedStyle(element);
      const display = style.display;
      expect(display).not.toBe("none");
      element.hidden = true;
      expect(style.display, element.localName).toBe("none");
      element.setAttribute("hidden", "until-found");
      expect(style.display, element.localName).toBe(display);
      element.hidden = false;
      expect(style.display, element.localName).toBe(display);
      expect(style.fontFamily).toBe(doc.fontFamily);
      expect(style.fontSize).toBe(doc.fontSize);
      expect(style.color).toBe(doc.color);
      expect(style.colorScheme).toBe(doc.colorScheme);
      expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    }
    for (const turn of main.querySelectorAll("cw-chat-turn")) {
      const body = getComputedStyle(turn.shadowRoot!.querySelector('[part~="body"]')!);
      expect(body.color).toBe(doc.color);
      expect(body.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    }
    const field = getComputedStyle(input.shadowRoot!.querySelector("textarea")!);
    expect(field.fontFamily).toBe(doc.fontFamily);
    expect(field.fontSize).toBe(doc.fontSize);
    const range = main.querySelector("cw-layout-preferences")!.shadowRoot!.querySelector("input")!;
    expect(getComputedStyle(range).accentColor).toBe(doc.accentColor);
    expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth);
  },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;
export const Browser: Story = { args: { preset: "browser" } };
export const System: Story = { args: { preset: "system" } };
export const Editorial: Story = { args: { preset: "editorial" } };
export const Dark: Story = { args: { preset: "dark" } };
