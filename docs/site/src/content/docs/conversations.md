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
