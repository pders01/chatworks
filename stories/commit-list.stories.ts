import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, userEvent } from "storybook/test";
import { html } from "lit";
import "@jpahd/chatworks/commit-list";

const main = "a".repeat(40),
  beds = "b".repeat(40),
  rota = "c".repeat(40),
  base = "d".repeat(40);
const commits = [
  { sha: main, message: "Merge the watering rota", authorName: "Mira", parentShas: [beds, rota] },
  { sha: beds, message: "Label the planting beds", authorName: "Mira", parentShas: [base] },
  { sha: rota, message: "Add a weekend volunteer", authorName: "Noor", parentShas: [base] },
  { sha: base, message: "Plan the community garden", authorName: "Noor", parentShas: [] },
];
const meta = {
  title: "Repository/Experimental source reading/Commit list",
  component: "cw-commit-list",
  render: () => html`<div class="story-panel">
    <cw-commit-list
      .commits=${commits}
      .selected=${beds}
      @cw:commit-select=${(event: HTMLElementEventMap["cw:commit-select"]) => {
        (event.currentTarget as HTMLElementTagNameMap["cw-commit-list"]).selected =
          event.detail.sha;
      }}
    ></cw-commit-list>
  </div>`,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Merge: Story = {};
export const NarrowColumn: Story = {
  decorators: [
    (story) => html`<div style="max-inline-size: 17rem; font: 1.125rem/1.5 Georgia, serif">
      ${story()}
    </div>`,
  ],
  play: async ({ canvasElement }) => {
    const list = canvasElement.querySelector("cw-commit-list")!;
    await list.updateComplete;
    const subjects = [...list.shadowRoot!.querySelectorAll("strong")];
    expect(subjects).toHaveLength(commits.length);
    for (const subject of subjects) {
      expect(subject.scrollWidth).toBeLessThanOrEqual(subject.clientWidth);
      expect(subject.scrollHeight).toBeLessThanOrEqual(subject.clientHeight);
    }
    expect(list.scrollWidth).toBeLessThanOrEqual(list.clientWidth);
  },
};

export const FilterAndSelect: Story = {
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector("cw-commit-list")!;
    const rows = () => el.shadowRoot!.querySelectorAll<HTMLButtonElement>("button");
    el.filter = "noor";
    await el.updateComplete;
    expect(rows()).toHaveLength(2);
    expect(el.selected).toBe(beds);
    await userEvent.click(rows()[0]);
    expect(el.selected).toBe(rota);
    el.filter = "missing";
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector("[role=status]")?.textContent).toContain("No matching");
    el.filter = "";
    await el.updateComplete;
    expect(rows()[2].getAttribute("aria-pressed")).toBe("true");
  },
};
