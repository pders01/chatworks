import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, fn, userEvent } from "storybook/test";
import { html, nothing } from "lit";
import "@jpahd/chatworks/message-input";

type Args = { value: string; disabled: boolean; controls: boolean };

const meta = {
  title: "Chat/Message input",
  component: "cw-message-input",
  args: { value: "", disabled: false, controls: false },
  render: ({ value, disabled, controls }: Args) => html`
    <main class="story-frame constrained centered">
      <cw-message-input
        style="width:min(100%, 48rem)"
        .value=${value}
        ?disabled=${disabled}
        label="Message"
      >
        ${controls
          ? html`<button
              slot="controls"
              type="button"
              class="story-button"
              @click=${(event: Event) => {
                const field = (event.currentTarget as HTMLElement).closest("cw-message-input")!;
                field.value = "When should we plant the herbs?";
                field.focus();
              }}
            >
              Use example
            </button>`
          : nothing}
      </cw-message-input>
    </main>
  `,
} satisfies Meta<Args>;
export default meta;
type Story = StoryObj<Args>;

export const TextOnly: Story = { args: { value: "Which beds need watering today?" } };

export const Keyboard: Story = {
  play: async ({ canvasElement }) => {
    const field = canvasElement.querySelector("cw-message-input")!;
    const sent = fn();
    const changed = fn();
    field.addEventListener("cw:message-submit", sent);
    field.addEventListener("input", changed);
    await field.updateComplete;
    const area = field.shadowRoot!.querySelector("textarea")!;
    field.focus();
    expect(field.shadowRoot!.activeElement).toBe(area);
    await userEvent.keyboard("/diff main{Shift>}{Enter}{/Shift}@garden");
    expect(changed).toHaveBeenCalled();
    expect(field.value).toBe("/diff main\n@garden");
    const ime = new KeyboardEvent("keydown", { key: "Enter", isComposing: true, cancelable: true });
    area.dispatchEvent(ime);
    expect(sent).not.toHaveBeenCalled();
    await userEvent.keyboard("{Enter}");
    expect(sent).toHaveBeenCalledOnce();
    expect(sent.mock.calls[0][0].detail).toEqual({ text: "/diff main\n@garden" });
    expect(area.value).toBe(field.value);
    field.value = "";
    await field.updateComplete;
    expect(area.value).toBe("");
    expect(field.shadowRoot!.querySelector("button")!.disabled).toBe(true);
  },
};

export const CallerControls: Story = {
  args: { controls: true },
  play: async ({ canvasElement }) => {
    const field = canvasElement.querySelector("cw-message-input")!;
    const sent = fn();
    field.addEventListener("cw:message-submit", sent);
    await userEvent.click(field.querySelector("button")!);
    expect(sent).not.toHaveBeenCalled();
    await userEvent.click(field.shadowRoot!.querySelector("button")!);
    expect(sent).toHaveBeenCalledOnce();
    expect(sent.mock.calls[0][0].detail.text).toBe("When should we plant the herbs?");
  },
};

export const Disabled: Story = { args: { value: "Waiting for a reply…", disabled: true } };
