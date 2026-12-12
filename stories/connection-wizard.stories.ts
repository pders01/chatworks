import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, fn } from "storybook/test";
import "@jpahd/chatworks/connection-wizard";
import { createStoryLlmConfigHost } from "./support/story-host.js";
import "./support/story-host.js";

type ConnectionWizardArgs = {
  outcome: "success" | "failure";
};

const meta = {
  title: "Compositions/Connection wizard",
  component: "cw-connection-wizard",
  parameters: {
    docs: {
      description: {
        component:
          "Guided provider setup with explicit connection validation, model discovery, and recoverable failure states.",
      },
    },
  },
  args: {
    outcome: "success",
  },
  render: (args: ConnectionWizardArgs) => {
    const llmConfigHost = createStoryLlmConfigHost();
    llmConfigHost.discoverModels = async () =>
      args.outcome === "failure"
        ? { modelIds: [], providerName: "Example AI", error: "Authentication failed (401)" }
        : {
            modelIds: ["example-code", "example-reasoning"],
            providerName: "Example AI",
            error: "",
          };

    return html`
      <cw-story-host .llmConfigHost=${llmConfigHost}>
        <div class="story-frame constrained">
          <cw-connection-wizard></cw-connection-wizard>
        </div>
      </cw-story-host>
    `;
  },
} satisfies Meta<ConnectionWizardArgs>;

export default meta;
type Story = StoryObj<ConnectionWizardArgs>;

async function openConnectionResult(
  canvasElement: HTMLElement,
  outcome: ConnectionWizardArgs["outcome"],
) {
  const wizard = canvasElement.querySelector("cw-connection-wizard");
  if (!wizard) throw new Error("Connection wizard did not render");
  await wizard.updateComplete;

  const root = wizard.shadowRoot;
  const baseUrl = root?.querySelector<HTMLInputElement>('input[placeholder^="https://"]');
  if (!baseUrl) throw new Error("Connection URL input did not render");
  baseUrl.value = "https://api.example.test/v1";
  baseUrl.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
  await wizard.updateComplete;

  findButton(root, "next").click();
  await wizard.updateComplete;
  findButton(root, "test connection").click();

  const selector = outcome === "failure" ? "[part~='error']" : "[part~='step-body']";
  await waitForState(wizard, selector, (element) =>
    outcome === "failure"
      ? element.textContent?.includes("Authentication failed") === true
      : element.textContent?.includes("Choose a model") === true,
  );
}

function findButton(root: ShadowRoot | null, label: string): HTMLButtonElement {
  const button = [...(root?.querySelectorAll<HTMLButtonElement>("button") ?? [])].find(
    (candidate) => candidate.textContent?.trim() === label,
  );
  if (!button) throw new Error(`Connection wizard button not found: ${label}`);
  return button;
}

async function waitForState(
  wizard: HTMLElementTagNameMap["cw-connection-wizard"],
  selector: string,
  matches: (element: Element) => boolean,
): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    await Promise.resolve();
    await wizard.updateComplete;
    const element = wizard.shadowRoot?.querySelector(selector);
    if (element && matches(element)) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`Connection wizard did not reach expected state: ${selector}`);
}

export const ExplicitRemoteDiscovery: Story = {
  render: () => {
    const host = createStoryLlmConfigHost();
    host.discoverModels = fn(host.discoverModels);
    const catalog = [
      {
        id: "remote",
        name: "Remote",
        type: "openai",
        defaultBaseUrl: "http://localhost.example.test/v1",
        defaultModelId: "",
        models: [],
      },
    ];
    return html`<cw-story-host .llmConfigHost=${host}>
      <div class="story-frame constrained">
        <cw-connection-wizard
          style="width:min(100%, 19rem)"
          .catalog=${catalog}
        ></cw-connection-wizard>
      </div>
    </cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const { discoverModels } = canvasElement.querySelector("cw-story-host")!.llmConfigHost;
    const wizard = canvasElement.querySelector("cw-connection-wizard")!;
    await wizard.updateComplete;
    const picker = wizard.shadowRoot!.querySelector("cw-combobox")!;
    picker.shadowRoot!.querySelector("input")!.focus();
    await picker.updateComplete;
    picker.shadowRoot!.querySelector('[role="option"]')!.dispatchEvent(new MouseEvent("mousedown"));
    await wizard.updateComplete;
    expect(discoverModels).not.toHaveBeenCalled();
    expect(wizard.shadowRoot!.querySelector('input[type="password"]')).not.toBeNull();
    expect(wizard.scrollWidth).toBeLessThanOrEqual(wizard.clientWidth);
    for (const step of wizard.shadowRoot!.querySelectorAll<HTMLButtonElement>(".step-dot")) {
      expect(step.scrollWidth).toBeLessThanOrEqual(step.clientWidth);
    }
    findButton(wizard.shadowRoot, "test connection").click();
    expect(discoverModels).toHaveBeenCalledTimes(1);
    await wizard.updateComplete;
  },
};

export const DiscoveryOnly: Story = {
  render: () => html`<div class="story-frame constrained">
    <cw-connection-wizard
      .discovery=${{
        async discoverModels() {
          return { modelIds: ["orchard"], providerName: "Garden", error: "" };
        },
      }}
    ></cw-connection-wizard>
  </div>`,
  play: async ({ canvasElement }) => {
    await openConnectionResult(canvasElement, "success");
    const wizard = canvasElement.querySelector("cw-connection-wizard")!;
    expect(wizard.shadowRoot!.querySelector("cw-combobox")!.options.map((o) => o.value)).toEqual([
      "orchard",
    ]);
  },
};

export const Offline: Story = {
  render: () => {
    const host = createStoryLlmConfigHost();
    host.discoverModels = fn(host.discoverModels);
    return html`<cw-story-host .llmConfigHost=${host}>
      <div class="story-frame constrained">
        <cw-connection-wizard
          .discovery=${null}
          .localEndpoints=${[{ name: "Garden", url: "http://localhost:9000/v1", models: [] }]}
        ></cw-connection-wizard>
      </div>
    </cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const wizard = canvasElement.querySelector("cw-connection-wizard")!;
    await wizard.updateComplete;
    const root = wizard.shadowRoot!;
    findButton(root, "Garden").click();
    await wizard.updateComplete;
    expect(root.textContent).not.toContain("test connection");
    findButton(root, "enter model ID").click();
    await wizard.updateComplete;
    const field = root.querySelector("cw-combobox")!;
    await field.updateComplete;
    const input = field.shadowRoot!.querySelector("input")!;
    input.value = "orchard";
    input.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    await wizard.updateComplete;
    findButton(root, "next").click();
    await wizard.updateComplete;
    const saved: string[] = [];
    wizard.addEventListener("gc-profile-save", (e) => saved.push(e.detail.profile.model));
    findButton(root, "save").click();
    expect(saved).toEqual(["orchard"]);
    expect(
      canvasElement.querySelector("cw-story-host")!.llmConfigHost.discoverModels,
    ).not.toHaveBeenCalled();
  },
};

export const ModelsDiscovered: Story = {
  play: ({ canvasElement }) => openConnectionResult(canvasElement, "success"),
};

export const AuthenticationFailure: Story = {
  args: { outcome: "failure" },
  play: ({ canvasElement }) => openConnectionResult(canvasElement, "failure"),
};
