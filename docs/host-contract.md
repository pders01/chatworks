# Host contracts

Chat components consume capabilities through
[`@lit/context`](https://lit.dev/docs/data/context/). Interfaces/contexts live in
`@jpahd/chatworks/host`. Any object with the same shape can provide an in-memory,
GraphQL, WebSocket or native bridge; components do not own transport or authority.

The optional [repository UI](repository-ui.md), [Commits reader](commits-reader.md)
and [source annotations](source-annotations.md) use separate explicit client/provider
contracts. They are not automatically bridged to `RepoHost`.

## Wiring at the application root

For git-chat, sign in through your application first. New chats need a
registered repository ID, even when the server has only one checkout.
This example checks the session, lists repositories and waits for a choice
before mounting the chat view. It uses the same-origin Connect adapter.

```ts
import { ContextProvider } from "@lit/context";
import { chatHostContext } from "@jpahd/chatworks/host";
import { createConnectRpcHosts } from "@jpahd/chatworks/adapters/connect-rpc";
import "@jpahd/chatworks/chat-view";

const root = document.createElement("main");
document.body.append(root);

async function startChat() {
  const { authHost, repoHost, chatHost } = createConnectRpcHosts();
  const { principal } = await authHost.whoami({});
  if (!principal) {
    root.textContent = "Sign in to choose a repository.";
    return;
  }
  const { repos } = await repoHost.listRepos({});
  if (!repos.length) {
    root.textContent = "No repositories available.";
    return;
  }

  const label = document.createElement("label");
  const picker = document.createElement("select");
  picker.id = "chat-repository";
  label.htmlFor = picker.id;
  label.textContent = "Repository ";
  picker.add(new Option("Choose a repository", ""));
  for (const repo of repos) picker.add(new Option(repo.label, repo.id));
  root.append(label, picker);

  new ContextProvider(root, { context: chatHostContext, initialValue: chatHost });
  const view = document.createElement("cw-chat-view");
  picker.addEventListener("change", () => {
    if (!picker.value) {
      view.remove();
      return;
    }
    view.repoId = picker.value;
    if (!view.isConnected) root.append(view);
  });
}

startChat().catch(() => { root.textContent = "Cannot load repositories."; });
```

The option value is the server ID, not the label, path or branch. Use the
JavaScript property `view.repoId` (in Lit, `.repoId=${selectedRepositoryId}`).
Switching repositories discards drafts; ask before switching if necessary.
On sign-out or account changes, unmount the view and discard the old hosts.
For applications that require send approval, wrap `chatHost.sendMessage`
**before** providing the host. This example forwards sends directly.

`createConnectRpcHosts({ baseUrl: "https://api.example.com" })` selects another
base URL; `{ transport }` accepts a custom Connect transport. This entry needs
the protocol/Connect peers; a custom host need not use it.

The two Lit contexts are `chatHostContext` for sessions and streaming and
`repoHostContext` for optional file mentions and previews. Provide only
the hosts your components need. Hosts must enforce authorization, bind
requests to their original scope and avoid silently changing authority
behind stable provided objects. UI availability/read-only flags are not
security controls.

The Connect adapter also returns `llmConfigHost` and `authHost` for your
application to call directly. Import their types, `LlmConfigHost` and
`AuthHost`, from `@jpahd/chatworks/adapters/connect-rpc`. Chatworks does
not provide or request Lit contexts for these services.

## RepoHost: file mentions and previews

For `@` suggestions, the only required method is `listTree({ repoId, ref?, path })`.
Return directory entries and the resolved ref. Add `getFilePreview({ repoId, ref?, path })`
for bounded previews, preserving the binary and truncation flags.
No Git history or repository discovery methods are required.

For example, provide a synthetic directory to all composers under one parent:

```ts
import { ContextProvider } from "@lit/context";
import { EntryType, repoHostContext, type RepoHost } from "@jpahd/chatworks/host";
import "@jpahd/chatworks/composer";

const files: RepoHost = {
  async listTree({ path }) {
    const file = { name: "garden.txt", type: EntryType.FILE, size: 12n, blobSha: "example" };
    return { entries: path ? [] : [file], refResolved: "example-snapshot" };
  },
};
const parent = document.createElement("section");
new ContextProvider(parent, { context: repoHostContext, initialValue: files });
const editor = document.createElement("cw-composer");
editor.repoId = "garden";
parent.append(editor);
document.body.append(parent);
```

For just one composer, assign the same object to `editor.repository` instead.
It replaces the context host entirely, even when it omits previews. Use
`null` to opt out or `undefined` to inherit context. The smaller
`cw-message-input` consumes no host at all.

`cw-chat-view` leaves diff markers in assistant replies and saved history
as text. It never calls `getDiff` to display a message. For a custom
transcript, `renderMarkdown(text, resolver)` from `@jpahd/chatworks/markdown`
can expand markers. The resolver runs before Markdown parsing, even for
markers inside code examples. Authorize each read, including the repository,
refs and path, before fetching a patch.

Set `cw-composer.fileMentionsDisabled=true` while a draft lacks an allocated
workspace. It suppresses repository-backed file suggestions and previews.
Supply the allocated `repoId` and clear the flag to resume on input.
Changing repoId, RepoHost or the flag clears scoped completion/preview caches and
fences pending responses **without resetting draft, attachments or focus**.
Use distinct draft repoIds for distinct workspace placements; their format is
host-owned.

### Additional Git reads in the Connect adapter

`createConnectRpcHosts().repoHost` also implements `ConnectRepoHost` from
`@jpahd/chatworks/adapters/connect-rpc`. Pass it directly to the composer or
provide it through `repoHostContext`. The adapter supplies directory listings
but not file previews. Keep the adapter reference for application-level reads:

| Method | Result |
| --- | --- |
| `listRepos({})` | Repositories the host exposes |
| `listBranches({ repoId })` | Separate branch and tag lists |
| `listCommits({ repoId, ref?, path?, limit, offset })` | Newest-first commits, optional exact-path filter, `hasMore` for paging |
| `getBlame({ repoId, ref?, path })` | 1-based attribution, short SHA and full SHA when available |
| `getDiff({ repoId, fromRef, toRef, path, … })` | Unified diff and resolved endpoints; supports rename, full-range and files-only options |

For ref selection, prefer `fullRef` over the display name: a branch and
a tag can share a name. Resolve the selector before paging through
immutable history.

## ChatHost: sessions and streaming

The chat view coordinates sessions and streaming. For navigation alone,
give `cw-session-sidebar` an array of sessions and set `actions = []`.
To add writes, supply only the methods you need on `mutations`. Set it
to `null` for no writes or `undefined` to inherit the chat host.

Use `listSessions({ repoId })` for the sidebar and `getSession({ sessionId })`
for the selected conversation and its messages. To change the list, implement
`renameSession({ sessionId, title })`, `deleteSession({ sessionId })` and
`pinSession({ sessionId, pinned })`.

A loaded conversation with no messages leaves the transcript area blank.
To display your own content, put a direct child in the `empty-state` slot:

```html
<cw-chat-view>
  <p slot="empty-state">Choose a conversation or start a new one.</p>
</cw-chat-view>
```

The view doesn't request commits or an activity summary for the empty state.
Activity summaries are not part of `ChatHost`. If your application needs
one, keep the adapter's `ConnectChatHost` reference and call
`adapter.chatHost.summarizeActivity({ repoId })` explicitly. This can
invoke a model.

Submitting a message, editing, retrying or regenerating calls `ChatHost.sendMessage`
directly. The chat view doesn't ask for confirmation or enforce a spending limit.
If you require approval, obtain it in your host **before** forwarding the request.
The Connect adapter forwards requests without a prompt. Enforce authorization
on the server as well.

To decline a send, throw before yielding any chunks. The view displays the
error and keeps the draft and existing transcript. The first chunk clears
the submitted draft or replaces the turns being edited or regenerated.
A failure after that point leaves the partial reply visible.

Return an async iterable from `sendMessage(req, { signal })`. A reply can
include `started`, `token`, `thinking`, `toolCall`, `toolResult` and `cardHit`
chunks. End the stream with `done` and honor cancellation. For a custom
transcript, `applyMessageChunk` from `@jpahd/chatworks/chunk` updates a user
and assistant turn pair without mutating earlier snapshots.

`cw-chat-view` waits for the session list before opening `initialSessionId`.
Switching sessions aborts an active reply and discards late results, including
history reads and reply chunks. An abort is a request to the
host, not a guarantee that a remote operation has stopped. Return matching
session IDs on history and stream messages.

The view keeps unsent text and completed files in memory per session, with
a separate draft for a new conversation. Switching discards unfinished file
reads. Inactive drafts share a 20 MiB upload budget: newer file sets take
priority. If a set no longer fits, the view keeps the text and reminds
you to reattach the files when you return. Deleting a session
drops its draft. Changing the chat host or repository, or disconnecting the
view, drops all drafts. Use the standalone composer for other storage policies.

`sendMessage` accepts sessionId, repoId, text, optional attachments and optional
`replaceFromMessageId`. An empty repoId is valid for hosts without a repository
concept. git-chat scopes session lists and new conversations to `repoId`.
An existing session uses its stored repository; changing the ID on a send
doesn't move the session.

A plain mock needs no generated message classes:

```ts
import type { ChatHost, MessageChunk } from "@jpahd/chatworks/host";

const mockChat: ChatHost = {
  async listSessions() {
    return { sessions: [] };
  },
  async getSession() {
    return { session: undefined, messages: [] };
  },
  async *sendMessage(_request, options): AsyncIterable<MessageChunk> {
    if (options?.signal?.aborted) return;
    yield { kind: { case: "token", value: "hello" } };
    if (options?.signal?.aborted) return;
    yield {
      kind: {
        case: "done",
        value: {
          sessionId: "s1",
          userMessageId: "u1",
          assistantMessageId: "a1",
          tokenCountIn: 1,
          tokenCountOut: 1,
          model: "test",
          error: "",
        },
      },
    };
  },
  async renameSession() {},
  async deleteSession() {},
  async pinSession() {},
};
```

### Composer controls and actions

The chat view shows the model reported on each reply and the session's
reported token counts. To show a selection for the next message, supply
a label or picker in the composer's `controls` slot:

```html
<cw-chat-view>
  <span slot="controls">Model: Garden</span>
</cw-chat-view>
```

Both `cw-chat-view` and `cw-composer` default to **no slash commands**.
A line like `/model garden` is ordinary message text unless you register
an action for it. To handle a command locally, set `slashCommands` on
the view or standalone composer. For example, register
`{ trigger: "plan", kind: "action", label: "/plan", hint: "Open a plan", example: "/plan North Bed" }`.
Submitting `/plan North Bed` then emits `gc:slash-action` with
`{ command: "plan", args: ["North Bed"] }` instead of sending a message.
Listen on the view or composer and handle the request in your application.

## LlmConfigHost: application-owned configuration and discovery

The Connect adapter exposes `llmConfigHost` for applications that use
git-chat. Creating the adapter does not read settings or probe endpoints.
Decide which providers to offer in your application and pass only display
data to `/catalog` or `cw-combobox`. Keep credentials out of option labels,
DOM attributes and events.

- **Configuration.** `getConfig({})` returns effective values, defaults,
  descriptions and groups. Write overrides with `updateConfig({ key, value })`.
- **Profiles.** `listProfiles({})` returns saved profiles and the active ID.
  `saveProfile({ profile })` creates or updates a profile and returns its ID.
  Use the returned ID, not a display name, for `activateProfile({ id })`.
  Only activate after a successful save with a nonempty ID: an empty ID
  deactivates the current profile. Remove a profile with `deleteProfile({ id })`.
- **Catalog.** `getProviderCatalog({})` reads the cached catalog.
  Use `refreshProviderCatalog({})` to request an upstream refresh.
- **Discovery.** `discoverLocalEndpoints({})` checks loopback endpoints.
  `discoverModels({ baseUrl, apiKey })` asks the selected endpoint for
  model IDs and the provider name, or returns an error string. Only call
  these methods when your application intends to perform discovery.
  The host must authorize the endpoint and any redirects and ensure that
  credentials are used only for the intended provider.

## AuthHost: host-owned authentication views

Use the adapter's `authHost` for your own sign-in or pairing UI.
It covers git-chat's local claim and SSH-pairing flows. Chatworks
components need neither the service nor the credentials it handles.

| Method                       | Semantics                                               |
| ---------------------------- | ------------------------------------------------------- |
| `whoami({})`                 | Principal/auth mode; empty principal is unauthenticated |
| `logout({})`                 | Invalidate session                                      |
| `localClaim({ token })`      | Exchange a one-time local token for a session           |
| `startPairing({})`           | Pairing ID, short code and expiry                       |
| `watchPairing({ sid })`      | Async paired/expired terminal event                     |
| `claim({ sid, claimToken })` | Establish session from the pairing claim token          |

## Component layering

Components and the host seam do not import adapters or generated protocol modules.
`EntryType` in `/host` and `MessageRole` in `/chat-types` are plain host-side
constants. Generated descriptors remain separate compatibility exports; custom
hosts do not need `$typeName` or generated runtime classes.
