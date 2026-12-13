import { expect, test } from "bun:test";
import { readAttachmentBatch } from "../../lib/attachments.js";
test("rejecting a file leaves room for later attachments in the batch", async () => {
  const files = [new File(["no"], "bad.bin"), new File(["ok"], "good.txt", { type: "text/plain" })];
  const { additions, rejections } = await readAttachmentBatch([], files);
  expect(additions.map((a) => a.filename)).toEqual(["good.txt"]);
  expect(rejections).toEqual(["bad.bin: unsupported type unknown"]);
});
