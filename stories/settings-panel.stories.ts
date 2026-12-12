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
