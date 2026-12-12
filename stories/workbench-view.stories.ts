import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, fn, userEvent, waitFor } from "storybook/test";
import "@jpahd/chatworks/workbench-view";
import { createWorkbenchFixture } from "./fixtures/workbench.js";

type Args = { state: "loaded" | "unbound" | "missing" | "error" };
const meta = {
  title: "Workbench/View",
  component: "cw-workbench-view",
  args: { state: "loaded" },
  argTypes: {
    state: {
      name: "Fixture state",
      description: "Synthetic registry scenario, not a component property.",
      table: { category: "Fixture" },
      control: "select",
      options: ["loaded", "unbound", "missing", "error"],
    },
  },
  parameters: {
    docs: {
      description: {
        component:
          "Direct or registry-driven view mounting and disposal. The library supplies the mount surface, while the extension owns its content and cleanup.",
      },
    },
  },
  render: ({ state }: Args) => {
    const registry = createWorkbenchFixture();
    registry.registerView({
      id: "garden.error",
      title: "Unavailable",
      mount() {
        throw new Error("Synthetic extension mount failed.");
      },
    });
    return html`<main class="story-frame constrained">
      <div class="story-stack">
        <h1>View mounting</h1>
        <cw-workbench-view
          .registry=${state === "unbound" ? undefined : registry}
          .viewId=${state === "missing"
            ? "garden.missing"
            : state === "error"
              ? "garden.error"
              : "garden.overview"}
          .empty=${"Choose a workbench view."}
        ></cw-workbench-view>
      </div>
    </main>`;
  },
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;
export const Direct: Story = {
  render: () => html`<main class="story-frame constrained">
    <h1>Watering schedule</h1>
    <cw-workbench-view
      .view=${{
        id: "water",
        mount(surface: HTMLElement, signal: AbortSignal) {
          const button = document.createElement("button");
          button.textContent = "Mark as watered";
          button.addEventListener(
            "click",
            () => {
              button.textContent = "Watered";
              button.disabled = true;
            },
            { signal },
          );
          surface.append(button);
        },
      }}
    ></cw-workbench-view>
  </main>`,
  play: async ({ canvasElement }) => {
    const view = canvasElement.querySelector("cw-workbench-view")!;
    await waitFor(() => expect(view.shadowRoot?.querySelector("button")).not.toBeNull());
    const button = view.shadowRoot!.querySelector("button")!;
    await userEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveTextContent("Watered");
    view.view = {
      id: "water",
      mount(surface) {
        surface.textContent = "No further watering today.";
      },
    };
    await waitFor(() =>
      expect(view.shadowRoot!.textContent).toContain("No further watering today."),
    );
    expect(button.isConnected).toBe(false);
  },
};
export const Loaded: Story = {
  play: async ({ canvasElement }) => {
    const view = canvasElement.querySelector("cw-workbench-view")!;
    await waitFor(() => expect(view.shadowRoot?.textContent).toContain("Beds are ready"));
    view.viewId = "garden.schedule";
    await waitFor(() => expect(view.shadowRoot?.textContent).toContain("Water seedlings"));
    expect(view.shadowRoot!.textContent).not.toContain("Beds are ready");
  },
};
export const Unbound: Story = {
  args: { state: "unbound" },
  play: async ({ canvasElement }) => {
    const view = canvasElement.querySelector("cw-workbench-view")!;
    await view.updateComplete;
    const message = view.shadowRoot!.querySelector('[part="empty"]')!;
    expect(message.getBoundingClientRect().height).toBeGreaterThan(32);
    expect(view.getBoundingClientRect().height).toBeGreaterThanOrEqual(
      message.getBoundingClientRect().height,
    );
  },
};
export const MissingView: Story = { args: { state: "missing" } };
export const MountError: Story = {
  args: { state: "error" },
  play: async ({ canvasElement }) => {
    const view = canvasElement.querySelector("cw-workbench-view")!;
    await waitFor(() =>
      expect(view.shadowRoot?.textContent).toContain("Synthetic extension mount failed."),
    );
    const error = fn();
    view.addEventListener("cw:view-error", error, { once: true });
    view.viewId = "garden.overview";
    await waitFor(() => expect(view.shadowRoot?.textContent).toContain("Beds are ready"));
    view.viewId = "garden.error";
    await waitFor(() => expect(error).toHaveBeenCalledOnce());
    expect(error.mock.calls[0][0].detail.viewId).toBe("garden.error");
  },
};
