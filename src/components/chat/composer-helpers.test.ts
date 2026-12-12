import { expect, test } from "bun:test";
import { readAttachmentBatch } from "../../lib/attachments.js";
import { diffSuggestions, modelSuggestions } from "./composer-suggestions.js";

test("only unambiguous diff selections can be inserted as ranges", () => {
  const branch = { name: "main", commit: "a".repeat(40), committerTime: 0n, subject: "" };
  const options = diffSuggestions(
    [branch, { ...branch, name: "topic/one" }, { ...branch, fullRef: "refs/tags/main" }],
    [
      { ...branch, fullRef: "refs/tags/main" },
      { ...branch, fullRef: "refs/tags/a..b" },
    ],
  );
  expect(options.map(({ value }) => value).filter((value) => value.endsWith("..HEAD"))).toEqual([
    "topic/one..HEAD",
    "refs/tags/main..HEAD",
  ]);
});

test("model discovery deduplicates results even with an unavailable catalog", async () => {
  const options = await modelSuggestions({
    getConfig: async () => ({ entries: [] }),
    getProviderCatalog: async () => {
      throw new Error("offline");
    },
    listProfiles: async () => ({ activeProfileId: "", profiles: [] }),
    discoverLocalEndpoints: async () => ({
      endpoints: [{ name: "local", url: "http://localhost", models: ["example", "example"] }],
    }),
  });
  expect(options).toEqual([{ label: "example", value: "example", description: "local (local)" }]);
});

test("rejecting a file leaves room for later attachments in the batch", async () => {
  const files = [new File(["no"], "bad.bin"), new File(["ok"], "good.txt", { type: "text/plain" })];
  const { additions, rejections } = await readAttachmentBatch([], files);
  expect(additions.map((a) => a.filename)).toEqual(["good.txt"]);
  expect(rejections).toEqual(["bad.bin: unsupported type unknown"]);
});
