import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, fn, waitFor } from "storybook/test";
import { GcSettingsPanel } from "@jpahd/chatworks/settings-panel";
import { createStoryLlmConfigHost } from "./support/story-host.js";
import "./support/story-host.js";

void GcSettingsPanel;

type SettingsArgs = {
  open: boolean;
  configKeyPrefix: string;
};

const meta = {
  title: "Compositions/Settings panel",
  component: "cw-settings-panel",
  parameters: {
    docs: {
      story: {
        inline: false,
        height: "360px",
      },
      description: {
        component:
          "Runtime layout, provider configuration, model discovery, and reusable LLM profiles over an injected configuration host.",
      },
    },
  },
  args: {
    open: true,
    configKeyPrefix: "",
  },
  render: (args: SettingsArgs) => html`
    <cw-story-host .llmConfigHost=${createStoryLlmConfigHost()}>
      <div class="story-frame">
        <cw-settings-panel
          .open=${args.open}
          .configKeyPrefix=${args.configKeyPrefix}
        ></cw-settings-panel>
      </div>
    </cw-story-host>
  `,
} satisfies Meta<SettingsArgs>;

export default meta;
type Story = StoryObj<SettingsArgs>;

export const Open: Story = {};

function profileFixture() {
  const host = createStoryLlmConfigHost();
  const existing = {
    id: "original",
    name: "Garden",
    model: "seedling",
    baseUrl: "https://garden.example/v1",
    backend: "openai",
    apiKey: "",
    temperature: "",
    maxTokens: "",
    systemPrompt: "",
  };
  host.listProfiles = async () => ({ profiles: [existing], activeProfileId: "" });
  host.activateProfile = fn(host.activateProfile);
  let attempt = 0;
  host.saveProfile = async () => {
    if (++attempt === 1) throw new Error("Try again");
    return { id: "new-id" };
  };
  return html`<cw-story-host .llmConfigHost=${host}
    ><cw-settings-panel open></cw-settings-panel
  ></cw-story-host>`;
}

function action(root: ShadowRoot, label: string) {
  const button = [...root.querySelectorAll("button")].find((b) => b.textContent?.trim() === label);
  if (!button) throw new Error("Missing action: " + label);
  return button;
}

export const RetryProfileSave: Story = {
  render: profileFixture,
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector("cw-story-host")!.llmConfigHost;
    const panel = canvasElement.querySelector("cw-settings-panel")!;
    await panel.updateComplete;
    const root = panel.shadowRoot!;
    action(root, "LLM").click();
    await waitFor(() => expect(root.querySelector(".profile-name")).not.toBeNull());
    action(root, "+ new connection").click();
    await panel.updateComplete;
    const wizard = root.querySelector("cw-connection-wizard")!;
    await wizard.updateComplete;
    action(wizard.shadowRoot!, "manual entry").click();
    await wizard.updateComplete;
    const name = wizard.shadowRoot!.querySelector("input")!;
    name.value = "Garden";
    name.dispatchEvent(new Event("input"));
    const messages: string[] = [];
    panel.addEventListener("gc:toast", (event) => messages.push(event.detail.message));
    const save = action(wizard.shadowRoot!, "save & activate");
    save.click();
    await waitFor(() => expect(messages).toContain("could not save profile: Try again"));
    expect(host.activateProfile).not.toHaveBeenCalled();
    expect(name.isConnected).toBe(true);
    expect(name.value).toBe("Garden");
    save.click();
    await waitFor(() => expect(host.activateProfile).toHaveBeenCalledWith({ id: "new-id" }));
    expect(host.activateProfile).toHaveBeenCalledTimes(1);
    expect(root.querySelector("cw-connection-wizard")).toBeNull();
  },
};

export const ReplacePendingDraft: Story = {
  render: profileFixture,
  play: async ({ canvasElement }) => {
    const host = canvasElement.querySelector("cw-story-host")!.llmConfigHost;
    const pending = Promise.withResolvers<{ id: string }>();
    let saves = 0;
    host.saveProfile = () => {
      saves++;
      return pending.promise;
    };
    const panel = canvasElement.querySelector("cw-settings-panel")!;
    await panel.updateComplete;
    const root = panel.shadowRoot!;
    action(root, "LLM").click();
    await panel.updateComplete;
    const add = action(root, "+ new connection");
    add.click();
    await panel.updateComplete;
    const first = root.querySelector("cw-connection-wizard")!;
    await first.updateComplete;
    action(first.shadowRoot!, "manual entry").click();
    await first.updateComplete;
    const save = action(first.shadowRoot!, "save & activate");
    save.click();
    save.click();
    expect(saves).toBe(1);
    await panel.updateComplete;
    expect(first.inert).toBe(true);
    add.click();
    await panel.updateComplete;
    const second = root.querySelector("cw-connection-wizard")!;
    expect(second).not.toBe(first);
    expect(second.inert).toBe(false);
    pending.resolve({ id: "old-draft" });
    await pending.promise;
    await panel.updateComplete;
    expect(host.activateProfile).not.toHaveBeenCalled();
    expect(second.isConnected).toBe(true);
    await second.updateComplete;
    action(second.shadowRoot!, "cancel").click();
    await panel.updateComplete;
  },
};

function settingsHost(label: string) {
  const host = createStoryLlmConfigHost();
  const entry = (key: string) => ({
    key,
    value: label,
    defaultValue: label,
    group: "chat",
    description: "",
    secret: false,
  });
  host.getConfig = async () => ({ entries: [entry("FIRST"), entry("SECOND")] });
  host.updateConfig = fn(host.updateConfig);
  return host;
}

export const ReplaceSettingsHost: Story = {
  render: () => html`<cw-story-host .llmConfigHost=${settingsHost("original")}>
    <cw-settings-panel open></cw-settings-panel>
  </cw-story-host>`,
  play: async ({ canvasElement }) => {
    const provider = canvasElement.querySelector("cw-story-host")!;
    const original = provider.llmConfigHost;
    const panel = canvasElement.querySelector("cw-settings-panel")!;
    await panel.updateComplete;
    const root = panel.shadowRoot!;
    action(root, "Chat").click();
    const first = () => root.querySelector("cw-combobox");
    await waitFor(() => expect(first()?.value).toBe("original"));
    const old = first()!;
    const edit = (field: HTMLElement, value: string) =>
      field.dispatchEvent(new CustomEvent("gc-input", { detail: value }));
    edit(old, "unsent");
    const replacement = settingsHost("replacement");
    provider.llmConfigHost = replacement;
    await provider.updateComplete;
    await waitFor(() => expect(first()?.value).toBe("replacement"));
    expect(old.isConnected).toBe(false);
    edit(old, "detached");
    edit(root.querySelectorAll("cw-combobox")[1], "current");
    await waitFor(() =>
      expect(replacement.updateConfig).toHaveBeenCalledWith({
        key: "SECOND",
        value: "current",
      }),
    );
    expect(original.updateConfig).not.toHaveBeenCalled();
    expect(replacement.updateConfig).toHaveBeenCalledTimes(1);
  },
};

export const DiscardPreviousConfig: Story = {
  render: () => html`<cw-story-host .llmConfigHost=${settingsHost("original")}>
    <cw-settings-panel open></cw-settings-panel>
  </cw-story-host>`,
  play: async ({ canvasElement }) => {
    const provider = canvasElement.querySelector("cw-story-host")!;
    const original = provider.llmConfigHost;
    const panel = canvasElement.querySelector("cw-settings-panel")!;
    const root = panel.shadowRoot!;
    const pending = Promise.withResolvers<Awaited<ReturnType<typeof original.getConfig>>>();
    const slow = settingsHost("stale");
    const result = await slow.getConfig({});
    slow.getConfig = fn(() => pending.promise);
    provider.llmConfigHost = slow;
    await waitFor(() => expect(slow.getConfig).toHaveBeenCalled());
    provider.llmConfigHost = original;
    action(root, "Chat").click();
    const first = () => root.querySelector("cw-combobox")?.value;
    await waitFor(() => expect(first()).toBe("original"));
    pending.resolve(result);
    await pending.promise;
    await panel.updateComplete;
    expect(first()).toBe("original");
  },
};

export const LoopbackDiscovery: Story = {
  render: () => {
    const host = createStoryLlmConfigHost();
    const getConfig = host.getConfig;
    host.getConfig = async () => {
      const { entries } = await getConfig({});
      return {
        entries: entries.map((entry) => {
          if (entry.key === "LLM_BASE_URL") return { ...entry, value: "http://localhost:9000/v1" };
          if (entry.key === "LLM_API_KEY") return { ...entry, value: "synthetic-only" };
          return entry;
        }),
      };
    };
    host.discoverModels = fn(host.discoverModels);
    return html`<cw-story-host .llmConfigHost=${host}
      ><cw-settings-panel open></cw-settings-panel
    ></cw-story-host>`;
  },
  play: async ({ canvasElement }) => {
    const { discoverModels } = canvasElement.querySelector("cw-story-host")!.llmConfigHost;
    await waitFor(() => expect(discoverModels).toHaveBeenCalledTimes(1));
    expect(discoverModels).toHaveBeenCalledWith({
      baseUrl: "http://localhost:9000/v1",
      apiKey: "",
    });
  },
};
