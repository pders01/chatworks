---
title: Compose a message
description: Start with a text field, add your own controls, or enable selected composer capabilities.
---

Use [`cw-message-input`](/api/message-input/classes/cwmessageinput/) if
you want a message and a send button. It has no repository, model or
attachment code. Use [`cw-composer`](/api/composer/classes/gccomposer/)
if you want the library to handle files or completions. Neither sends
anything over the network on your behalf when you submit.

## Accept text

<div class="dark:sl-hidden">

![A draft asking which beds need watering, with keyboard hints and a send button.](../../assets/screenshots/message-input-light.png)

</div>

<div class="light:sl-hidden">

![A draft asking which beds need watering, with keyboard hints and a send button.](../../assets/screenshots/message-input-dark.png)

</div>

Try this example in a browser project. Type a message and press Enter,
or use Shift+Enter for another line. The application adds a paragraph
for each accepted message.

```ts
import "@jpahd/chatworks/message-input";

const input = document.createElement("cw-message-input");
input.label = "Question";
input.placeholder = "Ask a question";
input.addEventListener("cw:message-submit", ({ detail }) => {
  const paragraph = document.createElement("p");
  paragraph.textContent = detail.text;
  input.before(paragraph);
  input.value = "";
});
document.body.append(input);
```

The submit event preserves whitespace but ignores blank drafts. A line
starting with `/diff` or `@src` is ordinary text. The field keeps its
value until you replace it. If acceptance is asynchronous, set `disabled`
while waiting and clear `value` only on success.

## Add a control

Append this to the first example. The button belongs to your application.
It can fill the field without editing the component or sending a message.

```ts
const example = document.createElement("button");
example.slot = "controls";
example.type = "button";
example.textContent = "Use example";
example.addEventListener("click", () => {
  input.value = "Which beds need watering today?";
  input.focus();
});
input.append(example);
```

Listen for the native `input` event and read `input.value` to follow edits.
Assigning a value in code doesn't emit that event. Slotted controls keep
their own behavior: disable them separately if needed.

## Accept files without commands

Switch to `cw-composer` for file picking, paste and drop. Its
`controls` slot can host the same kind of application-owned controls.
The queue count and **steer** button here are supplied by the example host.

<div class="dark:sl-hidden">

![A message draft with a host-provided queue count and steer button above the input, plus attachment and send controls.](../../assets/screenshots/composer-light.png)

</div>

<div class="light:sl-hidden">

![A message draft with a host-provided queue count and steer button above the input, plus attachment and send controls.](../../assets/screenshots/composer-dark.png)

</div>

This example accepts a draft locally. There are no repository lookups,
slash commands or model requests.

```ts
import "@jpahd/chatworks/composer";
import type { SendDetail } from "@jpahd/chatworks/events";

const composer = document.createElement("cw-composer");
composer.fileMentionsDisabled = true;
composer.slashCommands = [];
composer.placeholder = "Write a message";
const drafts: SendDetail[] = [];
composer.addEventListener("gc:send", (event) => {
  drafts.push(event.detail);
  composer.clearAfterSend();
});
document.body.append(composer);
```

For a network request, set `sending` while the request is in flight.
Clear the draft only after accepting it. On failure, keep the draft and
set `errorMsg` so the person writing it can recover.

To switch between drafts, keep a reference to `composer.draft` before
calling `composer.restoreDraft(next)`. Pass no argument to start empty.
The snapshot holds the original text (before slash command expansion)
and files that finished loading. Restoring it dismisses completions and
ignores late file reads. With `attachmentsDisabled`, only text is restored.

Keep snapshots in memory and treat their file data as immutable. Only
restore trusted drafts: previews and file bytes are shared, not copied.
Each edit replaces the snapshot, so after an asynchronous operation
you can check `composer.draft === submittedDraft` before clearing.

If you already have your own picker, you can instead use
[`readAttachmentBatch`](/api/attachments/functions/readattachmentbatch/)
from `/attachments` without importing either element. Pass the attachments
already in the draft and the selected files. Append only `additions`
and display `rejections`. The server must check its own limits.

## Suggest paths without reading files

You don't need a full [repository host](/guides/host-contract/) for file
names. Give the composer a listing function. This standalone example
uses a synthetic directory: type `@ga` and select `garden.txt`.

```ts
import "@jpahd/chatworks/composer";
import { EntryType } from "@jpahd/chatworks/host";

const editor = document.createElement("cw-composer");
editor.repoId = "garden";
editor.slashCommands = [];
editor.attachmentsDisabled = true;
editor.repository = {
  async listTree() {
    return {
      refResolved: "example-snapshot",
      entries: [
        { name: "garden.txt", type: EntryType.FILE, size: 12n, blobSha: "example-blob" },
      ],
    };
  },
};
document.body.append(editor);
```

- **Previews:** add `getFilePreview` to the same object for bounded file
  previews. No preview method means no preview request.
- **Commands:** omit the `slashCommands` assignment for the default set,
  or supply a subset from [`/slash`](/api/slash/overview/). Add
  `listBranches` for branch and tag suggestions. The composer emits
  `gc:slash-action` for `/model` and `/profile` without looking up models,
  profiles or endpoints. Handle `event.detail.command` and
  `event.detail.args` in your application.
- **Repository scope:** replace `repository` when switching clients and
  update `repoId` when switching scopes. Use `null` for no client or
  `undefined` to inherit one from context. An explicit client never
  borrows missing methods from context.
- **Files:** `attachmentsDisabled` removes the picker and excludes paste
  and drop. Turning it on clears pending files, not the text. It doesn't
  affect path mentions.
