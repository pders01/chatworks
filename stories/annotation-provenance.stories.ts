import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, userEvent } from "storybook/test";
import { html } from "lit";
import "@jpahd/chatworks/annotation-provenance";
import { sampleNotes } from "../examples/source-annotations/memory-client.js";

const meta = {
  title: "Repository/Experimental source reading/Annotation provenance",
  component: "cw-annotation-provenance",
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const MarginNote: Story = {
  render: () => {
    const item = sampleNotes()[1];
    item.annotation.target.commit = "b".repeat(40);
    item.placement = { ...item.placement, status: "moved", startLine: 16, endLine: 18 };
    return html`<article class="story-panel" style="max-inline-size: 30rem">
      <strong>${item.annotation.author.name}</strong>
      <p>${item.annotation.body}</p>
      <details open>
        <summary>Source</summary>
        <cw-annotation-provenance
          style="margin-block-start: .5rem"
          .item=${item}
        ></cw-annotation-provenance>
      </details>
    </article>`;
  },
  play: async ({ canvasElement }) => {
    const source = canvasElement.querySelector("cw-annotation-provenance")!;
    await source.updateComplete;
    const root = source.shadowRoot!;
    const { annotation } = sampleNotes()[1];
    expect(root.textContent).not.toContain(annotation.body);
    expect(root.textContent).not.toContain(annotation.author.name);
    expect(root.textContent).toContain("Moved anchor");
    expect(root.textContent).toContain("lines 16–18");
    expect(root.textContent).toContain("lines 12–14");
    expect(source.scrollWidth).toBeLessThanOrEqual(source.clientWidth + 1);
  },
};

export const InspectOriginal: Story = {
  render: () => html`<div class="story-panel" style="max-inline-size:18rem">
    <cw-annotation-provenance .item=${sampleNotes()[1]}></cw-annotation-provenance>
  </div>`,
  play: async ({ canvasElement }) => {
    const source = canvasElement.querySelector("cw-annotation-provenance")!;
    await source.updateComplete;
    const root = source.shadowRoot!;
    const summary = root.querySelector("summary")!;
    await userEvent.click(summary);
    expect(root.querySelector("details")!.open).toBe(true);
    expect(root.querySelector("pre")!.textContent).toContain("compute()");
    source.item = sampleNotes()[2];
    await source.updateComplete;
    expect(root.querySelector("details")!.open).toBe(false);
    expect(root.textContent).toContain("Stale anchor");
    expect(root.textContent).not.toContain("Current ");
    expect(source.scrollWidth).toBeLessThanOrEqual(source.clientWidth + 1);
  },
};
