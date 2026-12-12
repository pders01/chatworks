import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, userEvent } from "storybook/test";
import { html } from "lit";
import "@jpahd/chatworks/annotation-card";
import { sampleNotes } from "../examples/source-annotations/memory-client.js";

function staleNote() {
  const item = sampleNotes()[2];
  item.annotation.target.commit = "b".repeat(40);
  // A stale projection can carry obsolete coordinates from an earlier match.
  item.placement.startLine = 88;
  item.placement.endLine = 89;
  return item;
}

const meta = {
  title: "Repository/Experimental source reading/Annotation card",
  component: "cw-annotation-card",
  render: () => html`<div class="story-panel">
    <cw-annotation-card .item=${staleNote()}></cw-annotation-card>
  </div>`,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Stale: Story = {
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector("cw-annotation-card")!;
    await card.updateComplete;
    const root = card.shadowRoot!;
    expect(root.querySelector('[part="placement"]')!.textContent).toContain("Stale anchor");
    expect(root.querySelector('[part="placement"]')!.textContent).not.toContain("Current ");
    expect(root.querySelector('[part="provenance"]')!.textContent).toContain("lines 3–3");
  },
};
export const InspectOriginal: Story = {
  render: () => html`<div class="story-panel">
    <cw-annotation-card .item=${sampleNotes()[1]}>
      <button
        type="button"
        slot="actions"
        @click=${(event: Event) => {
          const button = event.currentTarget as HTMLButtonElement;
          button.textContent = "Marked for review";
        }}
      >
        Mark for review
      </button>
    </cw-annotation-card>
  </div>`,
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector("cw-annotation-card")!;
    await card.updateComplete;
    const root = card.shadowRoot!;
    await userEvent.click(root.querySelector("summary")!);
    expect(root.querySelector("details")!.open).toBe(true);
    expect(root.querySelector("pre")!.textContent).toContain("compute()");
    const button = card.querySelector("button")!;
    await userEvent.click(button);
    expect(button.textContent).toBe("Marked for review");
    expect(root.querySelector("button")).toBeNull();
    card.item = staleNote();
    await card.updateComplete;
    expect(root.querySelector("details")!.open).toBe(false);
    expect(root.textContent).toContain("Stale anchor");
  },
};
