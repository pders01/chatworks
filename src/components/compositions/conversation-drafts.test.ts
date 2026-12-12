import { expect, test } from "bun:test";
import { ConversationDrafts } from "./conversation-drafts.js";
import { MAX_ATTACHMENT_BYTES } from "../../lib/attachments.js";

test("inactive drafts retain text but never restore a partial file set", () => {
  const drafts = new ConversationDrafts();
  const file = {
    size: MAX_ATTACHMENT_BYTES,
    data: new Uint8Array(),
    filename: "a",
    mimeType: "text/plain",
  };
  const first = { text: "original", attachments: [file, file] };
  drafts.save(null, first);
  drafts.save("next", { text: "other", attachments: [file] });
  expect(drafts.take(null)).toEqual({
    draft: { text: "original", attachments: [] },
    filesExpired: true,
  });
  expect(first.attachments).toHaveLength(2);
  expect(drafts.take("next")?.draft.attachments).toEqual([file]);
  expect(drafts.take("next")).toBeUndefined();
  drafts.save("empty", { text: "", attachments: [] });
  expect(drafts.take("empty")).toBeUndefined();
});
