import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, userEvent } from "storybook/test";
import { html } from "lit";
import { modelOptions, providerOptions } from "@jpahd/chatworks/catalog";
import "@jpahd/chatworks/combobox";

const catalog = [
  {
    id: "garden",
    name: "Garden",
    models: [
      { id: "seedling", name: "Seedling" },
      { id: "orchard", name: "Orchard", contextWindow: 128000 },
    ],
  },
  { id: "local", name: "Local", models: ["seedling"] },
] as const;

const meta = {
  title: "Settings/Catalog",
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="display:grid;gap:1rem;padding:1rem;width:min(100%,24rem)">
      <label style="display:grid;gap:.25rem"
        >Provider
        <select
          class="story-button"
          @change=${(event: Event) => {
            const field = event.currentTarget as HTMLSelectElement;
            const provider = catalog.find((item) => item.id === field.value);
            const model = field.closest(".story-panel")!.querySelector("cw-combobox")!;
            model.options = modelOptions(provider?.models ?? [], provider?.name);
            model.value = "";
          }}
        >
          ${providerOptions(catalog).map((o) => html`<option value=${o.value}>${o.label}</option>`)}
        </select>
      </label>
      <div>
        <span>Model</span>
        <cw-combobox
          label="Model"
          placeholder="Search or type a model ID"
          .options=${modelOptions(catalog[0].models, catalog[0].name)}
          value="orchard"
        ></cw-combobox>
      </div>
    </div>
  </main>`,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
export const ProviderAndModel: Story = {};
export const SwitchProvider: Story = {
  play: async ({ canvasElement }) => {
    const model = canvasElement.querySelector("cw-combobox")!;
    await model.updateComplete;
    const input = model.shadowRoot!.querySelector("input")!;
    expect(input.value).toBe("Orchard");
    await userEvent.selectOptions(canvasElement.querySelector("select")!, "local");
    await model.updateComplete;
    expect(input.value).toBe("");
    await userEvent.click(input);
    expect(model.shadowRoot!.querySelectorAll('[role="option"]')).toHaveLength(1);
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(model.value).toBe("seedling");
    expect(model.options[0].description).toBe("Local");
  },
};
