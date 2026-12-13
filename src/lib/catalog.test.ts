import { describe, expect, test } from "bun:test";
import {
  formatSources,
  providerOptions,
  modelOptions,
  providerSources,
  hostOf,
} from "./catalog.js";

test("provider options sort a copy and keep stable IDs and unique sources", () => {
  const providers = [
    {
      id: "b",
      name: "Beta",
      type: "local",
      models: ["tiny", { id: "same", sources: ["one", "two"] }, { id: "more", sources: ["two"] }],
    },
    { id: "a", name: "Alpha" },
  ] as const;
  expect(providerOptions(providers)).toEqual([
    { value: "a", label: "Alpha", description: "" },
    { value: "b", label: "Beta", description: "local · 3 models · one+two" },
  ]);
  expect(providers[0].id).toBe("b");
});

test("formats every supplied provider without consulting route or credential metadata", () => {
  const providers = ["local", "anthropic", "custom"].map((id) => ({
    id,
    name: id,
    type: id,
    models: ["one"],
    get defaultBaseUrl(): never {
      throw new Error("display options do not need an endpoint");
    },
    get apiKey(): never {
      throw new Error("display options do not need credentials");
    },
  }));
  expect(providerOptions(providers).map(({ value }) => value)).toEqual([
    "anthropic",
    "custom",
    "local",
  ]);
});

test("model options accept plain IDs or display metadata without copying provider details", () => {
  const models = [
    { id: "z", name: "Friendly", contextWindow: 128000n, sources: ["example"] },
    "a",
    { id: "b", name: "" },
  ] as const;
  expect(modelOptions(models, "Garden")).toEqual([
    { value: "z", label: "Friendly", description: "Garden · 128K · example" },
    { value: "a", label: "a", description: "Garden" },
    { value: "b", label: "b", description: "Garden" },
  ]);
  expect(modelOptions([])).toEqual([]);
});

describe("formatSources", () => {
  test("returns empty string for missing input", () => {
    expect(formatSources(undefined)).toBe("");
    expect(formatSources([])).toBe("");
  });

  test("single source renders as the id itself", () => {
    expect(formatSources(["catwalk"])).toBe("catwalk");
  });

  test("multi-source renders joined with +", () => {
    expect(formatSources(["catwalk", "openrouter"])).toBe("catwalk+openrouter");
    expect(formatSources(["catwalk", "openrouter", "models-dev"])).toBe(
      "catwalk+openrouter+models-dev",
    );
  });

  test("preserves caller's source order (merge order matters)", () => {
    expect(formatSources(["openrouter", "catwalk"])).toBe("openrouter+catwalk");
  });
});

function prov(models: Array<{ sources?: string[] }>) {
  return {
    id: "garden",
    name: "Garden",
    models: models.map((model, i) => ({ id: String(i), ...model })),
  };
}

describe("providerSources", () => {
  test("empty models → empty list", () => {
    expect(providerSources(prov([]))).toEqual([]);
  });

  test("single model's sources become the provider's list", () => {
    expect(providerSources(prov([{ sources: ["catwalk"] }]))).toEqual(["catwalk"]);
  });

  test("dedups across models, preserves first-seen order", () => {
    const p = prov([
      { sources: ["catwalk", "openrouter"] },
      { sources: ["models-dev", "catwalk"] },
    ]);
    expect(providerSources(p)).toEqual(["catwalk", "openrouter", "models-dev"]);
  });

  test("tolerates missing sources field on a model", () => {
    expect(providerSources(prov([{}, { sources: ["catwalk"] }]))).toEqual(["catwalk"]);
  });
});

describe("hostOf", () => {
  test("extracts hostname without port", () => {
    expect(hostOf("https://api.fireworks.ai/inference/v1")).toBe("api.fireworks.ai");
    expect(hostOf("http://localhost:1234/v1")).toBe("localhost");
  });

  test("lowercases the hostname (URL spec says hostname is case-insensitive)", () => {
    expect(hostOf("https://API.Fireworks.ai/inference/v1")).toBe("api.fireworks.ai");
  });

  test("returns empty for blank or malformed input", () => {
    expect(hostOf("")).toBe("");
    expect(hostOf("not a url")).toBe("");
    expect(hostOf("//missing-scheme.com")).toBe("");
  });
});
