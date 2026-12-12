import { afterEach, expect, test } from "bun:test";
import {
  GcConnectionWizard,
  type ModelDiscovery,
  type ProfileSaveDetail,
} from "./connection-wizard.js";

afterEach(() => document.body.replaceChildren());

function button(wizard: GcConnectionWizard, name: string) {
  const match = [...wizard.shadowRoot!.querySelectorAll("button")].find(
    (b) => b.textContent?.trim() === name,
  );
  if (!match) throw new Error("Missing wizard action: " + name);
  return match;
}

function enter(field: HTMLInputElement, value: string) {
  field.value = value;
  field.dispatchEvent(new Event("input"));
}

async function start(wizard: GcConnectionWizard, url = "https://garden.example/v1") {
  await wizard.updateComplete;
  enter(wizard.shadowRoot!.querySelector("input")!, url);
  await wizard.updateComplete;
  button(wizard, "next").click();
  await wizard.updateComplete;
}

const response = { modelIds: ["orchard"], providerName: "Garden", error: "" };
const profile = {
  id: "one",
  name: "First",
  backend: "openai",
  baseUrl: "https://first.example/v1",
  model: "seedling",
  apiKey: "synthetic",
  temperature: "",
  maxTokens: "",
  systemPrompt: "",
};

test("a previous result cannot advance another attempt or clear its busy state", async () => {
  const wizard = new GcConnectionWizard();
  const first = Promise.withResolvers<typeof response>();
  const second = Promise.withResolvers<typeof response>();
  const pending = [first, second];
  wizard.discovery = { discoverModels: () => pending.shift()!.promise };
  document.body.append(wizard);
  await start(wizard);
  button(wizard, "test connection").click();
  await wizard.updateComplete;
  button(wizard, "back").click();
  await start(wizard);
  button(wizard, "test connection").click();
  await wizard.updateComplete;
  first.resolve(response);
  await first.promise;
  await wizard.updateComplete;
  expect(button(wizard, "connecting…").disabled).toBe(true);
  second.resolve({ ...response, error: "Current failure" });
  await second.promise;
  await wizard.updateComplete;
  expect(wizard.shadowRoot!.querySelector('[part="error"]')?.textContent).toBe("Current failure");
});

test("replacing discovery fences rendered controls, clears the key and ignores late replies", async () => {
  const result = Promise.withResolvers<typeof response>();
  const wizard = new GcConnectionWizard();
  wizard.discovery = { discoverModels: () => result.promise };
  document.body.append(wizard);
  await start(wizard);
  const input = wizard.shadowRoot!.querySelector<HTMLInputElement>('input[type="password"]')!;
  enter(input, "synthetic");
  const stale = button(wizard, "test connection");
  stale.click();
  const calls: Parameters<ModelDiscovery["discoverModels"]>[0][] = [];
  wizard.discovery = {
    async discoverModels(data) {
      calls.push(data);
      return response;
    },
  };
  stale.click();
  expect(calls).toHaveLength(0);
  await wizard.updateComplete;
  result.resolve(response);
  await result.promise;
  await wizard.updateComplete;
  expect(input.value).toBe("");
  button(wizard, "test connection").click();
  expect(calls).toEqual([{ baseUrl: "https://garden.example/v1", apiKey: "" }]);
});

test("editing another profile resets the draft and cannot save an old key for a new endpoint", async () => {
  const wizard = new GcConnectionWizard();
  const saved: ProfileSaveDetail[] = [];
  wizard.addEventListener("gc-profile-save", (e) => saved.push(e.detail));
  wizard.profile = profile;
  document.body.append(wizard);
  await wizard.updateComplete;
  button(wizard, "manual entry").click();
  await wizard.updateComplete;
  button(wizard, "save").click();
  expect(saved[0].profile.apiKey).toBe(profile.apiKey);
  const stale = button(wizard, "save");
  wizard.profile = { ...profile, id: "two", name: "Second" };
  stale.click();
  expect(saved).toHaveLength(1);
  await wizard.updateComplete;
  button(wizard, "manual entry").click();
  await wizard.updateComplete;
  const fields = wizard.shadowRoot!.querySelectorAll("input");
  enter(
    wizard.shadowRoot!.querySelector<HTMLInputElement>('input[type="password"]')!,
    "replacement",
  );
  enter(fields[1], "https://new.example/v1");
  await wizard.updateComplete;
  button(wizard, "save").click();
  expect(saved[1].profile).toMatchObject({
    id: "two",
    name: "Second",
    baseUrl: "https://new.example/v1",
    apiKey: "",
    model: "",
  });
  expect(profile.apiKey).toBe("synthetic");
});

test("disconnect invalidates a pending connection even after reattachment", async () => {
  const wizard = new GcConnectionWizard();
  const result = Promise.withResolvers<typeof response>();
  wizard.discovery = { discoverModels: () => result.promise };
  document.body.append(wizard);
  await start(wizard);
  button(wizard, "test connection").click();
  wizard.remove();
  document.body.append(wizard);
  result.resolve(response);
  await result.promise;
  await wizard.updateComplete;
  expect(button(wizard, "test connection").disabled).toBe(false);
});
