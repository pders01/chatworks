import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import "@jpahd/chatworks/workbench-switcher";
import { WorkbenchRegistry } from "@jpahd/chatworks/workbench";
import { createWorkbenchFixture } from "./fixtures/workbench.js";

type Args = { empty: boolean };
const meta = {
  title: "Workbench/Switcher",
  component: "cw-workbench-switcher",
  args: { empty: false },
  argTypes: {
    empty: {
      name: "Empty fixture",
      description: "Synthetic fixture contents, not a component property.",
      table: { category: "Fixture" },
      control: "boolean",
    },
  },
  render: ({ empty }: Args) => html`<main class="story-frame constrained">
    <div class="story-stack">
      <h1>View navigation</h1>
      <p>
        Switching emits intent and changes the active registry view. It does not mount content by
        itself.
      </p>
      <cw-workbench-switcher
        .registry=${empty ? new WorkbenchRegistry() : createWorkbenchFixture()}
      ></cw-workbench-switcher>
    </div>
  </main>`,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;
export const Direct: Story = {
  render: () => html`<main class="story-frame constrained">
    <h1>Garden workspace</h1>
    <cw-workbench-switcher
      label="Garden views"
      selected="beds"
      .views=${[
        { id: "beds", title: "Garden beds" },
        { id: "water", title: "Watering schedule" },
        { id: "supplies", title: "Seeds and supplies" },
      ]}
    ></cw-workbench-switcher>
  </main>`,
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector("cw-workbench-switcher")!;
    await bar.updateComplete;
    const chosen = fn();
    bar.addEventListener("cw:view-selected", chosen, { once: true });
    const buttons = bar.shadowRoot!.querySelectorAll("button");
    await userEvent.click(buttons[1]!);
    expect(chosen.mock.calls[0][0].detail).toEqual({ id: "water", region: "primary" });
    expect(bar.selected).toBe("beds");
    bar.selected = "water";
    await bar.updateComplete;
    expect(buttons[1]).toHaveAttribute("aria-current", "page");
    expect(buttons[0]).not.toHaveAttribute("aria-current");
  },
};
export const Loaded: Story = {
  play: async ({ canvasElement }) => {
    const switcher = canvasElement.querySelector("cw-workbench-switcher")!;
    await switcher.updateComplete;
    const selected = fn();
    switcher.addEventListener("cw:view-selected", selected, { once: true });
    await userEvent.click(
      [...switcher.shadowRoot!.querySelectorAll("button")].find((button) =>
        button.textContent?.includes("Schedule"),
      )!,
    );
    await waitFor(() => expect(switcher.registry!.activeView()).toBe("garden.schedule"));
    expect(selected).toHaveBeenCalledOnce();
  },
};
export const Empty: Story = { args: { empty: true } };
