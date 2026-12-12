---
title: Display a chat turn
description: Render a message with Chatworks and update it without a server or a chat session.
---

Chatworks is a library of web components built with Lit. You can display a
single message, connect a conversation to your own service, or put a file
browser beside it. Your application decides where the data comes from.

## Start with one message

A **turn** is one entry in a conversation. If you already have the text,
you don't need a session, credentials or a connection to git-chat.

In a browser project that bundles npm imports, install
`@jpahd/chatworks`, `lit` (version 3) and `@lit/context`. These guides
describe the current source tree. The experimental repository components
require a [build with Repokit packages](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md)
and may not be in the registry release.

Add this to your browser entry module:

```ts
import "@jpahd/chatworks/chat-turn";
import { MessageRole } from "@jpahd/chatworks/chat-types";

const message = document.createElement("cw-chat-turn");
const turn = {
  id: "review-1",
  role: MessageRole.ASSISTANT,
  content: "The README changed.",
};
message.turn = turn;
document.body.append(message);
```

The first import registers [`cw-chat-turn`](/api/chat-turn/classes/cwchatturn/).
Assign a [`Turn`](/api/chat-types/type-aliases/turn/) object to the `turn`
property, not an HTML attribute. You should see “The README changed.”

## Update the same element

Append this to the module. The button goes in the component's `actions`
slot, so your application can offer a control without editing the component.

```ts
const details = document.createElement("button");
details.type = "button";
details.slot = "actions";
details.textContent = "Show details";
details.addEventListener("click", () => {
  message.turn = { ...turn, content: "README.md: one line added." };
  details.remove();
});
message.append(details);
```

Before the click, your message should look like this:

<div class="dark:sl-hidden">

![Assistant message “The README changed.” with the Show details button beside the author.](../../assets/screenshots/readme-light.png)

</div>

<div class="light:sl-hidden">

![Assistant message “The README changed.” with the Show details button beside the author.](../../assets/screenshots/readme-dark.png)

</div>

Click **Show details** in your application. Lit sees a new object and updates the message.
Changing only `message.turn.content` in place wouldn't notify the component.
Use `content` for plain text. The optional `html` field expects sanitized
markup; don't put raw model output there.

## Add a conversation or a repository

See [Choose a component](/components/) for a transcript, a standalone
composer and other ways to build on this example.

For a conversation with sessions and streaming replies, provide a
[chat host](/guides/host-contract/). For a file browser, inject a client
into the [repository components](/guides/repository-ui/). One does not
require the other. See [Choose an integration](/integration/) for how
Chatworks, Repokit and git-chat fit together.

To try the components with synthetic data, run `npm run storybook` after
[development setup](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md).
Open **Chat** for individual pieces or **Compositions** for a connected chat view. The [styling guide](/guides/styling/) explains how to change
their appearance without depending on internal selectors.
