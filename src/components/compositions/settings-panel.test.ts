import { expect, test } from "bun:test";
import { ContextProvider } from "@lit/context";
import { llmConfigHostContext, type LlmConfigHost } from "../../host.js";
import { GcSettingsPanel } from "./settings-panel.js";

test("confirmed reset only writes settings exposed by the panel", async () => {
  const calls: string[] = [];
  const done = Promise.withResolvers<void>();
  const entries = ["safety", "repo", "webhook", "layout", "", "llm", "chat", "session"].map(
    (group) => ({
      group,
      key: "DEMO_" + group,
      value: "edited",
      defaultValue: "initial",
      description: "",
      secret: false,
    }),
  );
  const unused = async (): Promise<never> => {
    throw new Error("Unexpected host call");
  };
  const host: LlmConfigHost = {
    async getConfig() {
      return { entries };
    },
    async updateConfig({ key, value }) {
      calls.push(key + "=" + value);
      if (key === "DEMO_session") done.resolve();
    },
    async listProfiles() {
      return { profiles: [], activeProfileId: "" };
    },
    async getProviderCatalog() {
      return { providers: [] };
    },
    saveProfile: unused,
    deleteProfile: unused,
    activateProfile: unused,
    discoverModels: unused,
    discoverLocalEndpoints: unused,
    refreshProviderCatalog: unused,
  };
  const root = document.createElement("section");
  document.body.append(root);
  new ContextProvider(root, { context: llmConfigHostContext, initialValue: host }).hostConnected();
  const panel = new GcSettingsPanel();
  const confirm = globalThis.confirm;
  try {
    panel.open = true;
    root.append(panel);
    await panel.updateComplete;
    await new Promise((resolve) => setTimeout(resolve, 0));
    const reset = panel.shadowRoot!.querySelector<HTMLButtonElement>(
      ".settings-sidebar-footer button",
    )!;
    globalThis.confirm = () => false;
    reset.click();
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelectorAll(".config-modified-badge")).toHaveLength(3);
    globalThis.confirm = () => true;
    reset.click();
    await done.promise;
    expect(calls).toEqual(["DEMO_llm=initial", "DEMO_chat=initial", "DEMO_session=initial"]);
  } finally {
    globalThis.confirm = confirm;
    root.remove();
  }
});
