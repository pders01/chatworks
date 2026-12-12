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
application through the `actions` slot. The reply shows token counts without
assuming a price. [Supply a cost label](/conversations/#show-usage-and-optional-cost)
if your application knows what to display.

<div class="dark:sl-hidden">

![An assistant turn with copy and regenerate controls, a model name in the header and token counts below the reply.](../../assets/screenshots/chat-turn-light.png)

</div>

<div class="light:sl-hidden">

![An assistant turn with copy and regenerate controls, a model name in the header and token counts below the reply.](../../assets/screenshots/chat-turn-dark.png)

</div>

- For a custom speaker name or controls shared by two turns,
  [group a question and answer](/conversations/#group-a-question-and-answer)
  in ordinary HTML.
- To display a conversation, pass an array of turns to
  [`/message-list`](/api/message-list/overview/). You still own the array.
  [Choose transcript controls](/conversations/#display-a-transcript)
  or combine the list with a draft for each session.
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
can handle just the session list. [Browse conversations](/conversations/)
shows how to filter and select sessions without a host, then add renaming.

Use [`/connection-wizard`](/api/connection-wizard/overview/) to configure
one profile. Your application handles saving and activation.
To try the wizard with no server, supply just the connection test. This
example returns a fixed list for a synthetic endpoint.

```ts
import "@jpahd/chatworks/connection-wizard";

const wizard = document.createElement("cw-connection-wizard");
wizard.discovery = {
  async discoverModels({ baseUrl }) {
    return baseUrl === "https://garden.example/v1"
      ? { providerName: "Garden", modelIds: ["orchard"], error: "" }
      : { providerName: "", modelIds: [], error: "Use https://garden.example/v1" };
  },
};
document.body.append(wizard);
```

Paste `https://garden.example/v1`, choose **next**, then **test connection**.
Set `wizard.discovery = null` to skip discovery entirely, or leave it
`undefined` to use an inherited host. Handle `gc-profile-save` to
persist the profile and `gc-profile-cancel` to dismiss the wizard. Don't log
the save event: it can contain a key.

<div class="dark:sl-hidden">

![The connection wizard at the model selection step after successful discovery.](../../assets/screenshots/connection-wizard-light.png)

</div>

<div class="light:sl-hidden">

![The connection wizard at the model selection step after successful discovery.](../../assets/screenshots/connection-wizard-dark.png)

</div>

## Choose a provider and model

If you already have a list, you don't need a wizard or a configuration host.
[`providerOptions`](/api/catalog/functions/provideroptions/) sorts a copy by
display name. [`modelOptions`](/api/catalog/functions/modeloptions/) keeps
the order you supply. Neither helper loads data or registers any components.

<div class="dark:sl-hidden">

![A provider menu set to Garden and a searchable model field set to Orchard.](../../assets/screenshots/catalog-light.png)

</div>

<div class="light:sl-hidden">

![A provider menu set to Garden and a searchable model field set to Orchard.](../../assets/screenshots/catalog-dark.png)

</div>

Use native selects when only listed values are valid. In this example,
switching providers replaces the model choices. Save **both IDs**, not just
the model name: both providers offer `seedling`.

```ts
import { modelOptions, providerOptions } from "@jpahd/chatworks/catalog";

const catalog = [
  { id: "garden", name: "Garden", models: ["seedling", "orchard"] },
  { id: "local", name: "Local", models: ["seedling"] },
];

const provider = document.createElement("select");
const model = document.createElement("select");
provider.name = "provider";
model.name = "model";

for (const { label, value } of providerOptions(catalog)) {
  provider.add(new Option(label, value));
}
function updateModels() {
  const selected = catalog.find(item => item.id === provider.value);
  const options = modelOptions(selected?.models ?? []);
  model.replaceChildren(...options.map(o => new Option(o.label, o.value)));
  model.disabled = options.length === 0;
}
provider.addEventListener("change", updateModels);
updateModels();

for (const field of [provider, model]) {
  const label = document.createElement("label");
  label.append(field === provider ? "Provider " : "Model ", field);
  document.body.append(label);
}
```

For searchable suggestions, assign the same options to
[`cw-combobox`](/api/combobox/overview/). It accepts free text: `gc-input`
reports typed text, while `gc-select` carries a chosen option in `detail`.
Clear the model field when the provider changes. If you have model metadata,
pass objects such as `{ id: "orchard", name: "Orchard", contextWindow: 128000 }`
instead of strings to show a label and context size. The host still decides
which choices are available and whether to accept a typed ID.

## Edit layout preferences

Use [`/layout-preferences`](/api/layout-preferences/overview/) for a
settings page or a live preview. It needs no configuration host and
doesn't modify the document or browser storage.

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
import type { SettingKey } from "@jpahd/chatworks/layout-preferences";

const editor = document.createElement("cw-layout-preferences");
const saved: Partial<Record<SettingKey, string>> = { "sidebar-width": "300px" };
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

Read `event.detail.key` and `event.detail.value` for one edit, or
`editor.values` for the current snapshot. Widths use pixels. A font size
of 85% emits `0.85rem`. Apply edits to the part of your page that needs
them. To reset the sliders to their defaults, assign `editor.values = {}`.

## Read source or a patch

- Have a patch string? Give it to [`/diff-view`](/api/diff-view/overview/).
  No repository client is required.
- Need a file browser? Import [tabs](/api/file-tabs/overview/),
  [a picker](/api/file-picker/overview/), [a lazy tree](/api/repository-tree/overview/)
  or [a source preview](/api/source-preview/overview/) individually.
  [Repository UI](/guides/repository-ui/) shows how to connect them.
- Need history or notes? The [Commits reader](/guides/commits-reader/) and
  [annotation panel](/guides/source-annotations/) each take a separate client.
  You can use either without a conversation.

### Select a commit from local data

If you already have a page of history, [`cw-commit-list`](/api/commit-list/overview/)
only needs the rows. Leave the filter empty to show all of them. A parent
outside this page or hidden by the filter isn't necessarily a root.

<div class="dark:sl-hidden">

![Four commits in a garden project, with two lines of development joining at a merge. The planting bed change is selected.](../../assets/screenshots/commit-list-light.png)

</div>

<div class="light:sl-hidden">

![Four commits in a garden project, with two lines of development joining at a merge. The planting bed change is selected.](../../assets/screenshots/commit-list-dark.png)

</div>

```ts
import "@jpahd/chatworks/commit-list";

const list = document.createElement("cw-commit-list");
const parent = "b".repeat(40);
list.commits = [
  { sha: "a".repeat(40), message: "Add the watering rota", authorName: "Noor", parentShas: [parent] },
  { sha: parent, message: "Label the beds", authorName: "Mira" },
];
list.addEventListener("cw:commit-select", ({ detail }) => {
  list.selected = detail.sha;
});

const search = document.createElement("input");
search.type = "search";
search.setAttribute("aria-label", "Filter commits");
search.oninput = () => { list.filter = search.value; };
document.body.append(search, list);
```

Supply up to 400 unique full lowercase commit IDs, newest first. The list
emits the full SHA even if you supply a shorter display label. Your host
decides whether to load details or navigate.

### Display a note without a client

[`cw-annotation-card`](/api/annotation-card/overview/) accepts a resolved note
or a smaller display record. Here the original note refers to line 5, but
the host placed it on line 8 in a different commit. The change in position
doesn't prove that the note still applies.

<div class="dark:sl-hidden">

![A stale note about a cache, with a warning that the original comment changed and a disclosure for the original selected text.](../../assets/screenshots/annotation-card-light.png)

</div>

<div class="light:sl-hidden">

![A stale note about a cache, with a warning that the original comment changed and a disclosure for the original selected text.](../../assets/screenshots/annotation-card-dark.png)

</div>

```ts
import "@jpahd/chatworks/annotation-card";

const card = document.createElement("cw-annotation-card");
card.item = {
  annotation: {
    id: "watering",
    category: "question",
    state: "open",
    author: { name: "Noor", kind: "human" },
    createdAt: "2026-04-18T12:00:00Z",
    revision: 1,
    body: "Should the rota include weekends?",
    target: {
      commit: "a".repeat(40),
      path: "garden.md",
      startLine: 5, endLine: 5,
      whitespace: "exact",
      quote: { exact: "Water the beds every morning." },
    },
  },
  placement: {
    status: "moved", ref: "b".repeat(40),
    path: "garden.md", startLine: 8, endLine: 8,
  },
};
document.body.append(card);
```

Omit `placement` if you only have the original note. Leave out `target.quote`
when the viewer shouldn't receive the source text. The card treats notes as
plain text and has no built-in edits. To let the user act on a note, put a
button in the `actions` slot and handle the click in your application.

### Keep the note in your own layout

If the page already shows the author and note, use
[`cw-annotation-provenance`](/api/annotation-provenance/overview/) instead
of repeating the entire card. Here the page owns the Source disclosure.
The component compares the recorded target with the supplied placement.

<div class="dark:sl-hidden">

![A margin note with Source expanded, showing a moved anchor, its original location, and a collapsed quotation.](../../assets/screenshots/annotation-provenance-light.png)

</div>

<div class="light:sl-hidden">

![A margin note with Source expanded, showing a moved anchor, its original location, and a collapsed quotation.](../../assets/screenshots/annotation-provenance-dark.png)

</div>

```ts
import "@jpahd/chatworks/annotation-provenance";

const source = document.createElement("cw-annotation-provenance");
source.item = {
  annotation: {
    createdAt: "2026-04-18T12:00:00Z",
    revision: 1,
    target: {
      commit: "a".repeat(40),
      path: "garden.md",
      startLine: 5, endLine: 5,
      whitespace: "exact",
    },
  },
  placement: {
    status: "moved", ref: "b".repeat(40),
    path: "garden.md", startLine: 8, endLine: 8,
  },
};

const note = document.createElement("p");
note.textContent = "Should the rota include weekends?";
const details = document.createElement("details");
const summary = document.createElement("summary");
summary.textContent = "Source";
details.append(summary, source);
document.body.append(note, details);
```

You can also assign a resolved annotation directly. Omit `target.quote`
when the source text shouldn't be sent to the browser. Closing the
disclosure only hides the text from view.

## Add controls or switch views

[`/combobox`](/api/combobox/overview/) accepts free text alongside suggestions.
[`/loading-indicator`](/api/loading-indicator/overview/) registers a spinner
and a banner. For notifications, listen for `gc:toast` or import
[`/toast`](/api/toast/overview/) and mount `cw-toast` in the same root.

For a short list of destinations, give the [switcher](/api/workbench-switcher/overview/)
a `views` array and handle `cw:view-selected`. For searchable actions,
give the [command palette](/api/command-palette/overview/) a `commands` array
and handle `cw:command-selected`. Neither requires an extension or a registry.

<div class="dark:sl-hidden">

![Searching for “water” in the command palette finds Show watering schedule in the Garden category.](../../assets/screenshots/command-palette-light.png)

</div>

<div class="light:sl-hidden">

![Searching for “water” in the command palette finds Show watering schedule in the Garden category.](../../assets/screenshots/command-palette-dark.png)

</div>

The [workbench guide](/guides/workbench/) shows both patterns and when
to add a registry. A chat transcript and a source preview can sit side
by side in an ordinary layout without it.
