---
title: Choose a component
description: Choose between individual controls, chat and repository components, and assembled workflows.
---

Start with what your application already does. If you have messages and a
send function, you can build a conversation without adopting Chatworks'
session management, provider settings or workbench.

Each import below starts with `@jpahd/chatworks`. Import the component
you render, not the entire package. The default import also loads the
Connect adapter and registers components you may not need.

## Show a message or a transcript

Use [`/chat-turn`](/api/chat-turn/overview/) for [one message](/).
The same element can show a reasoning summary, tool activity and attachments.
In this example, the **copy** and **regenerate** buttons come from the
application through the `actions` slot.

<div class="dark:sl-hidden">

![An assistant turn with copy and regenerate controls, collapsed thinking and tool details, and a reply.](../../assets/screenshots/chat-turn-light.png)

</div>

<div class="light:sl-hidden">

![An assistant turn with copy and regenerate controls, collapsed thinking and tool details, and a reply.](../../assets/screenshots/chat-turn-dark.png)

</div>

- To display a conversation, pass an array of turns to
  [`/message-list`](/api/message-list/overview/). You still own the array.
- To build your own message layout, use [`/attachment`](/api/attachment/overview/),
  [`/thinking-disclosure`](/api/thinking-disclosure/overview/) or
  [`/tool-event`](/api/tool-event/overview/) separately.

## Accept a draft

Use [`/message-input`](/api/message-input/overview/) for a multiline
draft, keyboard submission and a send button. Use [`/composer`](/api/composer/overview/)
when you also want file attachments, slash commands or path suggestions.
The **steer** button below is an application control, not a built-in action.

<div class="dark:sl-hidden">

![A message draft with a host-provided queue count and steer button above the input, plus attachment and send controls.](../../assets/screenshots/composer-light.png)

</div>

<div class="light:sl-hidden">

![A message draft with a host-provided queue count and steer button above the input, plus attachment and send controls.](../../assets/screenshots/composer-dark.png)

</div>

See [Compose a message](/compose/) for standalone examples, including a
file-name picker that doesn't read file contents.

## Add sessions and provider setup

If you want the library to coordinate sessions and streamed responses,
use [`/chat-view`](/api/chat-view/overview/) with [injected hosts](/guides/host-contract/).
For an existing chat UI, [`/session-sidebar`](/api/session-sidebar/overview/)
can handle just the session list. Renaming and pinning use the chat host.

Use [`/connection-wizard`](/api/connection-wizard/overview/) to configure
one profile without mounting [`/settings-panel`](/api/settings-panel/overview/).
Provide a configuration host for discovery. Handle `gc-profile-save` to
persist the profile and `gc-profile-cancel` to dismiss the wizard. Don't log
the save event: it can contain a key.

<div class="dark:sl-hidden">

![The connection wizard at the model selection step after successful discovery.](../../assets/screenshots/connection-wizard-light.png)

</div>

<div class="light:sl-hidden">

![The connection wizard at the model selection step after successful discovery.](../../assets/screenshots/connection-wizard-dark.png)

</div>

## Edit layout preferences

Use [`/layout-preferences`](/api/layout-preferences/overview/) for a
settings page or a live preview. Unlike the full settings panel, it needs
no configuration host and doesn't modify the document or browser storage.

<div class="dark:sl-hidden">

![Three sliders showing a 260px sidebar, 820px content width and 84% font size.](../../assets/screenshots/layout-preferences-light.png)

</div>

<div class="light:sl-hidden">

![Three sliders showing a 260px sidebar, 820px content width and 84% font size.](../../assets/screenshots/layout-preferences-dark.png)

</div>

The editor leaves the supplied object alone. To discard edits, assign
the saved values again. Only user edits emit `cw:layout-change`.

```ts
import "@jpahd/chatworks/layout-preferences";

const editor = document.createElement("cw-layout-preferences");
const saved = { "sidebar-width": "300px" };
editor.values = saved;
const discard = document.createElement("button");
discard.type = "button";
discard.textContent = "Discard edits";
discard.disabled = true;
editor.addEventListener("cw:layout-change", () => {
  discard.disabled = false;
});
discard.onclick = () => {
  editor.values = saved;
  discard.disabled = true;
};
document.body.append(editor, discard);
```

Widths use pixels. A font size of 85% emits `0.85rem`. To apply a change
immediately and persist it, pass the event's `key` and `value` to
[`set`](/api/settings/functions/set/) from `@jpahd/chatworks/settings`.
This updates the document root, so use it only for page-wide preferences.

## Read source or a patch

- Have a patch string? Give it to [`/diff-view`](/api/diff-view/overview/).
  No repository client is required.
- Need a file browser? [Repository UI](/guides/repository-ui/) provides tabs,
  a picker, a lazy tree and a source preview.
- Need history or notes? The [Commits reader](/guides/commits-reader/) and
  [annotation panel](/guides/source-annotations/) each take a separate client.
  You can use either without a conversation.

## Add controls or switch views

[`/combobox`](/api/combobox/overview/) accepts free text alongside suggestions.
[`/loading-indicator`](/api/loading-indicator/overview/) registers a spinner
and a banner. For notifications, listen for `gc:toast` or import
[`/toast`](/api/toast/overview/) and mount `cw-toast` in the same root.

Use the [workbench](/guides/workbench/) only if you need to register
commands or mount replaceable views. A chat transcript and a source preview
can sit side by side in an ordinary layout without it.
