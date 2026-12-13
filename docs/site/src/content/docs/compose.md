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
The snapshot holds the original text and files that finished loading.
Restoring it dismisses completions and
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

A [repository host](/guides/host-contract/) needs only a listing function.
Pass the same object directly or through `repoHostContext`. This standalone
example uses a synthetic directory: type `@ga` and select `garden.txt`.

```ts
import "@jpahd/chatworks/composer";
import { EntryType } from "@jpahd/chatworks/host";

const editor = document.createElement("cw-composer");
editor.repoId = "garden";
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
- **Repository scope:** replace `repository` when switching clients and
  update `repoId` when switching scopes. Use `null` for no client or
  `undefined` to inherit one from context. An explicit client never
  borrows missing methods from context.
- **Files:** `attachmentsDisabled` removes the picker and excludes paste
  and drop. Turning it on clears pending files, not the text. It doesn't
  affect path mentions.

## Add slash commands

By default, the composer sends slash-prefixed messages as text. Register
only the commands your application handles. This example adds a local
action, a normal message with completion, and a searchable command list:

```ts
import "@jpahd/chatworks/composer";
import type { SlashCommand } from "@jpahd/chatworks/slash";
import type {} from "@jpahd/chatworks/events";

const commands: SlashCommand[] = [
  {
    trigger: "plan", kind: "action", label: "/plan",
    hint: "Open a planting plan", example: "/plan North Bed",
    suggest: () => ["North Bed", "South Bed"].map(value => ({ value, label: value })),
  },
  {
    trigger: "ask", kind: "passthrough", label: "/ask",
    hint: "Send a question", example: "/ask when to sow?",
  },
  {
    trigger: "commands", kind: "help", label: "/commands",
    hint: "List garden commands", example: "/commands",
  },
];

const editor = document.createElement("cw-composer");
const result = document.createElement("output");
editor.slashCommands = commands;
editor.addEventListener("gc:slash-action", ({ detail }) => {
  if (detail.command === "plan") result.textContent = detail.args[0] ?? "Choose a bed";
});
document.body.append(editor, result);
```

- **Action:** submit `/plan North Bed` to receive one argument, `"North Bed"`.
  Actions match a single line only. Unknown commands and multiline drafts
  are normal messages.
- **Passthrough:** `/ask when to sow?` goes through `gc:send` with the prefix
  intact. Handle it like any other draft.
- **Help:** submit `/commands` to open the list. Choosing an entry inserts
  it for editing. No trigger name, including `help`, is reserved.

A [command](/api/slash/interfaces/slashcommand/) can supply `suggest`
for argument completion. Return an array or a promise of suggestions.
While completing that argument, even `@` goes to your provider instead
of the file picker. The composer filters by label or value, shows up to 20 matches and
discards stale results. Use the arrow keys to select and Tab or Enter
to insert. Insertion never submits a command.

By default, completion replaces the whole argument. Set `argCompletion: "word"`
to replace just the last word. For `/plan spring no`, the callback receives
`{ priorArgs: ["spring"], currentToken: "no" }`. Replace the command array
when changing providers or switching application scopes. Your callback
receives draft text as you type; only pass it to trusted services.
