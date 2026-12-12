---
title: Browse conversations
---

A session list doesn't need to know how messages are stored. Supply the rows,
listen for a selection and decide when to show it. This example uses only
local data: it doesn't mount a chat view, connect to a server or send messages.

## Show a list without editing controls

<div class="dark:sl-hidden">

![A session filter and a list of garden conversations with message counts, without rename, delete or pin controls.](../../assets/screenshots/sessions-light.png)

</div>

<div class="light:sl-hidden">

![A session filter and a list of garden conversations with message counts, without rename, delete or pin controls.](../../assets/screenshots/sessions-dark.png)

</div>

```ts
import { GcSessionSidebar, type SessionSummary } from "@jpahd/chatworks/session-sidebar";

const sidebar = new GcSessionSidebar<SessionSummary>();
sidebar.sessions = [
  { id: "soil", title: "Test the soil", messageCount: 2, pinned: false },
  { id: "beds", title: "Plan the garden beds", messageCount: 4, pinned: true },
];
sidebar.actions = [];
sidebar.addEventListener("gc:select-session", ({ detail }) => {
  sidebar.selected = detail.sessionId;
});
document.body.append(sidebar);
```

Pinned rows come first. The sidebar preserves the supplied order within each
group, and filters by title. IDs must be unique. For complete
[`ChatSession`](/api/host/interfaces/chatsession/) records, you can also use
`document.createElement("cw-session-sidebar")`.

## Allow one operation

Add this to the example to allow renaming with **F2** or a double click.
**Enter** or leaving the field commits a nonempty change. **Escape** cancels.

```ts
sidebar.actions = ["rename"];
sidebar.mutations = {
  async renameSession({ sessionId, title }) {
    sidebar.sessions = sidebar.sessions.map(row =>
      row.id === sessionId ? { ...row, title } : row
    );
  },
};
```

The example replaces the array locally. If the operation instead writes to a
service, refresh the rows on `gc:sessions-changed` and handle `gc:error`.
Supply `pinSession` for pinning. An explicit `mutations` object never borrows
missing methods from context. Use `null` to disable both writes or leave it
`undefined` to inherit a [chat host](/guides/host-contract/#chathost-sessions-and-streaming).

Omit `actions` for all available controls. The **new** and **delete** actions
only emit `gc:new-chat` and `gc:delete-session`; the parent decides what to
create or delete. Deletion requires two clicks within three seconds.

## Use your own vocabulary

If your application calls sessions *threads*, change the labels on the
standalone sidebar. This variation on the first example offers just one
action. Try filtering for “soil”, then choose **New thread**.

```ts
import type { SessionSidebarLabels } from "@jpahd/chatworks/session-sidebar";

const labels: SessionSidebarLabels = {
  heading: "Threads",
  filter: "Filter threads",
  empty: "No threads yet",
  noMatches: "No matching threads",
  new: "New thread",
};
sidebar.labels = labels;
sidebar.actions = ["new"];
sidebar.addEventListener("gc:new-chat", () => {
  const id = crypto.randomUUID();
  sidebar.sessions = [
    { id, title: "Untitled", messageCount: 0, pinned: false },
    ...sidebar.sessions,
  ];
  sidebar.selected = id;
  sidebar.clearFilter();
});
```

Changing the selection or replacing the rows keeps the filter. Here the host
clears it **after creating** the thread so the new title can appear. Clearing a
nonempty filter cancels a rename or delete confirmation just like typing in
the field. It doesn't select a row, emit a selection event or request focus.

Replace `labels` to update the wording. Omitted or blank values keep the
defaults. The filter label also supplies the placeholder; omit the ellipsis.
You can also override `rename`, `pin`, `unpin`, `delete`, `confirmDelete` and
the `messageCount` function. Return the complete count phrase, such as
“1 post”, for the row's accessible name. The visible count stays numeric.

## Group a question and answer

Use individual [chat turns](/) when a source, note or action belongs to
the whole exchange. For example, a garden index can answer a question from
a local guide. The reader can check the source and write a note without
adding either to the conversation.

<div class="dark:sl-hidden">

![A question and an answer from Garden index, followed by a source excerpt and a separate note field.](../../assets/screenshots/exchange-light.png)

</div>

<div class="light:sl-hidden">

![A question and an answer from Garden index, followed by a source excerpt and a separate note field.](../../assets/screenshots/exchange-dark.png)

</div>

Put the two turns and the controls in the same article:

```html
<article id="planting" style="display: grid; gap: 1rem">
  <cw-chat-turn></cw-chat-turn>
  <cw-chat-turn><span slot="speaker">Garden index</span></cw-chat-turn>
  <details open>
    <summary>Source: Planting guide, page 6</summary>
    <blockquote>Move tomatoes outdoors after the last frost.</blockquote>
  </details>
  <label>My note <input type="text"></label>
</article>
```

Then assign the messages in your browser module:

```ts
import "@jpahd/chatworks/chat-turn";
import { MessageRole } from "@jpahd/chatworks/chat-types";

const article = document.getElementById("planting")!;
const [question, answer] = article.querySelectorAll("cw-chat-turn");
question.turn = {
  id: "question", role: MessageRole.USER,
  content: "When can I move my tomatoes outside?",
};
answer.turn = {
  id: "answer", role: MessageRole.ASSISTANT,
  content: "Wait until the last frost has passed.",
};
```

The `speaker` slot replaces the displayed role name, not the role or any
model metadata. Remove the span to restore the default name. For a button
that acts on just one message, use [that turn's actions slot](/#update-the-same-element).
The source disclosure and note field are ordinary HTML. This example
doesn't save the note.

## Display a transcript

Use [`cw-message-list`](/api/message-list/overview/) on its own for a saved
conversation. Use stable, unique turn IDs and replace the array when content
changes. Set `label` to distinguish the transcript from other conversations
on the page. It names the log for assistive technology without adding a
visible heading. An omitted or blank label defaults to “Chat messages”.
This example only offers **copy**. The application supplies the token
counts and an illustrative price label.

<div class="dark:sl-hidden">

![A copy-only transcript. The reply shows 1,284 input tokens, 412 output tokens and the supplied estimate of €0.009.](../../assets/screenshots/transcript-light.png)

</div>

<div class="light:sl-hidden">

![A copy-only transcript. The reply shows 1,284 input tokens, 412 output tokens and the supplied estimate of €0.009.](../../assets/screenshots/transcript-dark.png)

</div>

```ts
import "@jpahd/chatworks/message-list";
import { MessageRole, type Turn } from "@jpahd/chatworks/chat-types";

const list = document.createElement("cw-message-list");
list.label = "Garden discussion";
list.actions = ["copy"];
list.turns = [
  { id: "question", role: MessageRole.USER, content: "When should we plant the tomatoes?" },
  {
    id: "answer", role: MessageRole.ASSISTANT,
    content: "Wait until the last frost has passed.",
    tokensIn: 1_284, tokensOut: 412, costLabel: "Estimated €0.009",
  },
];
list.addEventListener("gc:update-turns", ({ detail }) => {
  list.turns = detail.updater(list.turns);
});
document.body.append(list);
```

The updater handles thinking and tool disclosures without mutating your
array. Set `actions = []` to omit the built-in turn buttons. Omit the
property for the standard controls, or name just the ones you support:

- `"edit"` requests a replacement via `gc:edit-turn`. Its detail contains
  `text`, `replaceFromMessageId` and the user turn's array index, `sliceAt`.
  Empty or unchanged edits return focus to Edit without resending. The
  comparison ignores surrounding whitespace and normalizes line endings.
- `"regenerate"` emits `gc:regenerate` for the latest completed pair.
  Edit and regenerate require a user turn followed by an assistant reply
  with persisted IDs (not prefixed with `local-`).
- `"retry"` emits `gc:retry` only for a failed, non-streaming assistant reply
  at the end of the list immediately after a user message. This includes
  local attempts without permanent IDs. Set `sending` during a request to
  suppress resend actions.

These are requests to the parent. The list never sends a message itself.

### Show usage and optional cost

Both `cw-chat-turn` and `cw-message-list` display the counts you supply on
a reply. Omit an unknown count rather than setting it to zero. During
streaming, the progress indicator takes the place of this metadata.

Omit `costLabel` for counts alone. You can also supply just a label, such
as “Included in subscription”. The label is plain text, not an amount used
for send confirmation. For a live reply, assign a new turn with the label
once you know the applicable price.

If you know the rates, [`estimateCostUsd`](/api/catalog/functions/estimatecostusd/)
calculates a numeric estimate. For example, to replace the euro label above
with a USD estimate using **synthetic** rates per million tokens:

```ts
import { estimateCostUsd } from "@jpahd/chatworks/catalog";

const reply = list.turns[1];
const rates = { in: 3, out: 12 };
if (reply.tokensIn != null && reply.tokensOut != null) {
  const usd = estimateCostUsd(reply.tokensIn, reply.tokensOut, rates);
  list.turns = list.turns.map(turn =>
    turn === reply ? { ...turn, costLabel: "Estimated $" + usd.toFixed(3) } : turn
  );
}
```

When using [`findModelPricing`](/api/catalog/functions/findmodelpricing/),
pass only the relevant provider: `findModelPricing(id, [provider])`.
The first matching model ID wins. Check for `null` before estimating:
unknown pricing and explicit zero rates both produce a numeric estimate
of zero.

If you want the fixed rates from `@jpahd/chatworks/chat-types`, set
`costLabel` to the result of [`estimateCost(model, tokensIn, tokensOut)`](/api/chat-types/functions/estimatecost/).
It assumes fallback rates even for unknown models. Neither estimate is a bill.

## Render a streamed reply

The [chunk helpers](/api/chunk/overview/) also work without a chat view.
This independent example uses a short synthetic stream. For a live reply,
use the async iterable returned by your chat host instead of `stream`.

```ts
import "@jpahd/chatworks/message-list";
import { applyMessageChunk, chunk, type TurnPair } from "@jpahd/chatworks/chunk";
import { MessageRole } from "@jpahd/chatworks/chat-types";

const transcript = document.createElement("cw-message-list");
transcript.actions = ["copy"];
document.body.append(transcript);

let pair: TurnPair = {
  user: { id: "local-u", role: MessageRole.USER, content: "When should we plant?" },
  assistant: { id: "local-a", role: MessageRole.ASSISTANT, content: "", streaming: true },
};
const stream = [
  chunk.token("After the "), chunk.token("last frost."),
  chunk.done({
    sessionId: "beds", userMessageId: "u", assistantMessageId: "a",
    tokenCountIn: 5, tokenCountOut: 5, model: "garden", error: "",
  }),
];
for await (const part of stream) {
  pair = applyMessageChunk(pair, part);
  transcript.turns = [pair.user, pair.assistant];
}
```

The helper returns a new pair when content changes. It doesn't start a
request or know which session is visible. Stop applying chunks when the
request is superseded. Handle transport errors separately from a terminal
`done` chunk that reports an error.

When a reply fails, keep any partial text, set `streaming: false` and
provide a nonempty `error`. Both a standalone turn and a transcript show
**Response incomplete.** even with no actions. The marker doesn't print
the error itself. If no text arrived, `applyMessageChunk` uses the terminal
error as the message body, so only pass it errors suitable for display.

## Keep a draft for each session

Combine the sidebar and transcript examples above with a
[plain message input](/compose/). This small local example accepts messages
in memory. Switching sessions restores the draft for the selected ID.

```ts
import "@jpahd/chatworks/message-input";

const input = document.createElement("cw-message-input");
const histories = new Map<string, Turn[]>([["beds", list.turns]]);
const drafts = new Map<string, string>();
sidebar.sessions = sidebar.sessions.map(row => ({
  ...row, messageCount: histories.get(row.id)?.length ?? 0,
}));
sidebar.selected = "beds";
sidebar.addEventListener("gc:select-session", ({ detail }) => {
  const id = detail.sessionId;
  list.turns = histories.get(id) ?? [];
  input.value = drafts.get(id) ?? "";
});
input.addEventListener("input", () => drafts.set(sidebar.selected, input.value));
input.addEventListener("cw:message-submit", ({ detail }) => {
  list.turns = [...list.turns, {
    id: crypto.randomUUID(), role: MessageRole.USER, content: detail.text,
  }];
  histories.set(sidebar.selected, list.turns);
  sidebar.sessions = sidebar.sessions.map(row =>
    row.id === sidebar.selected ? { ...row, messageCount: list.turns.length } : row
  );
  drafts.delete(sidebar.selected);
  input.value = "";
});
document.body.append(input);
```

For asynchronous persistence, capture the session ID and submitted draft
before awaiting the write. Only clear the field if it still shows that draft.
Use separate maps for different accounts or repositories if IDs can repeat.
