import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, fireEvent, fn } from "storybook/test";
import { html } from "lit";
import "@jpahd/chatworks/layout-preferences";

const meta = {
  title: "Settings/Layout preferences",
  component: "cw-layout-preferences",
  render: () => html`<main class="story-frame constrained centered">
    <cw-layout-preferences style="width:min(100%, 30rem)"></cw-layout-preferences>
  </main>`,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Defaults: Story = {
  play: async ({ canvasElement }) => {
    const editor = canvasElement.querySelector("cw-layout-preferences")!;
    await editor.updateComplete;
    const ranges = [...editor.shadowRoot!.querySelectorAll("input")];
    const aligned = () => new Set(ranges.map((range) => range.getBoundingClientRect().left));
    expect(aligned().size).toBe(1);
    const original = editor.style.cssText;
    try {
      editor.style.inlineSize = "min(100%, 19rem)";
      editor.style.font = "1.125rem Georgia, serif";
      expect(aligned().size).toBe(1);
      expect(editor.scrollWidth).toBeLessThanOrEqual(editor.clientWidth);
    } finally {
      editor.style.cssText = original;
    }
  },
};

export const EditLocally: Story = {
  play: async ({ canvasElement }) => {
    const editor = canvasElement.querySelector("cw-layout-preferences")!;
    const changed = fn();
    editor.addEventListener("cw:layout-change", changed);
    await editor.updateComplete;
    const ranges = editor.shadowRoot!.querySelectorAll("input");
    for (const [index, label, key, value, display] of [
      [0, "Sidebar width", "sidebar-width", "261px", "261px"],
      [1, "Content max width", "content-max-width", "840px", "840px"],
      [2, "Font size", "font-size", "0.85rem", "85%"],
    ] as const) {
      const control = ranges[index];
      expect(control.labels?.[0].textContent).toBe(label);
      control.focus();
      // Synthetic key events don't trigger native range stepping.
      control.stepUp();
      fireEvent.input(control);
      await editor.updateComplete;
      expect(changed.mock.calls[index][0].detail).toEqual({ key, value });
      expect(control.getAttribute("aria-valuetext")).toBe(display);
      expect(editor.shadowRoot!.querySelectorAll('[part="setting-value"]')[index].textContent).toBe(
        display,
      );
      expect(editor.shadowRoot!.activeElement).toBe(control);
    }
    editor.values = {};
    await editor.updateComplete;
    expect(changed).toHaveBeenCalledTimes(3);
    expect(ranges[2].value).toBe("84");
  },
};
