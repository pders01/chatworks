# Host contracts

Chat components consume capabilities through
[`@lit/context`](https://lit.dev/docs/data/context/). Interfaces/contexts live in
`@jpahd/chatworks/host`. Any object with the same shape can provide an in-memory,
GraphQL, WebSocket or native bridge; components do not own transport or authority.

The optional [repository UI](repository-ui.md), [Commits reader](commits-reader.md)
and [source annotations](source-annotations.md) use separate explicit client/provider
contracts. They are not automatically bridged to `RepoHost`.

## Wiring at the application root

The optional Connect adapter targets a host-selected server:

```ts
import { LitElement, html } from "lit";
import { provide } from "@lit/context";
import { customElement } from "lit/decorators.js";
import { chatHostContext, type ChatHost } from "@jpahd/chatworks/host";
import { createConnectRpcHosts } from "@jpahd/chatworks/adapters/connect-rpc";
import "@jpahd/chatworks/chat-view";

@customElement("my-app")
export class MyApp extends LitElement {
  private hosts = createConnectRpcHosts(); // Same-origin; cookies included.

  @provide({ context: chatHostContext })
  private chatHost: ChatHost = this.hosts.chatHost;

  override render() {
    return html`<cw-chat-view></cw-chat-view>`;
  }
}
```

`createConnectRpcHosts({ baseUrl: "https://api.example.com" })` selects another
base URL; `{ transport }` accepts a custom Connect transport. This entry needs
the protocol/Connect peers; a custom host need not use it.

Provide `RepoHost` for file previews and completion in the composer. `AuthHost` is
optional and no component consumes it directly. Hosts must enforce authorization,
bind requests to their original scope and avoid silently changing authority behind
stable provided objects. UI availability/read-only flags are not security controls.

## RepoHost: optional read-only Git access

The composer uses this host for file and ref suggestions and file previews.
It can turn `/diff README.md` into `[[diff path=README.md]]` in the outgoing
message. This is text, not a request for a patch.

`cw-chat-view` leaves diff markers in assistant replies and saved history
as text. It never calls `getDiff` to display a message. For a custom
transcript, `renderMarkdown(text, resolver)` from `@jpahd/chatworks/markdown`
can expand markers. The resolver runs before Markdown parsing, even for
markers inside code examples. Authorize each read, including the repository,
refs and path, before fetching a patch.

| Method                                                | Semantics                                                                                  |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `listRepos({})`                                       | Repositories the host exposes                                                              |
| `listBranches({ repoId })`                            | Separate branches and tags arrays                                                          |
| `listCommits({ repoId, ref?, path?, limit, offset })` | Newest-first commits, optional exact-path filter, `hasMore` for paging                     |
| `listTree({ repoId, ref?, path })`                    | Directory entries plus resolved ref                                                        |
| `getFilePreview?({ repoId, ref?, path })`             | Host-bounded composer preview, preserving binary/truncated facts                           |
| `getBlame?({ repoId, ref?, path })`                   | Optional 1-based attribution, short SHA and full SHA when available                        |
| `getDiff({ repoId, fromRef, toRef, path, … })`        | Unified diff and resolved endpoints; supports explicit rename/full-range/file-list options |

For branch and tag suggestions, provide `fullRef` (for example,
`refs/heads/main` or `refs/tags/main`) alongside the display `name`. The
composer inserts an explicit range such as `refs/tags/main..HEAD` because
a single argument with a slash looks like a path to `/diff`. It omits
ambiguous legacy names. A ref can move, and a tag's `commit` may identify
a tag object. Resolve the selector before paging through immutable history.

For a standalone `cw-composer`, set its `repository` property to an
object implementing only `listTree`. Add `getFilePreview` or `listBranches`
if needed. This replaces the context host for that editor, not just the
supplied methods. Set `repository` to `null` to opt out or `undefined`
to inherit context. The smaller `cw-message-input` consumes no host at all.

Set `cw-composer.fileMentionsDisabled=true` while a draft lacks an allocated
workspace. It suppresses repository-backed file suggestions/previews and `/diff`
completion. Supply its allocated `repoId` and clear the flag to resume on input.
Changing repoId, RepoHost or the flag clears scoped completion/preview caches and
fences pending responses **without resetting draft, attachments or focus**.
Use distinct draft repoIds for distinct workspace placements; their format is
host-owned.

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
The Connect adapter still provides `summarizeActivity({ repoId })` for
applications that explicitly request a summary. This can invoke a model.
Other chat hosts can omit the method.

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
concept; repository-routing hosts must define its default meaning explicitly.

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

With the default commands, `/model garden` and `/profile Shared Garden`
emit `gc:slash-action` on the composer. Listen on the chat view for
`event.detail.command` and `event.detail.args`. A profile name with spaces
is one argument. Only the application can act on the request and update
the label. Neither command sends a message or changes configuration by itself.
Set `view.slashCommands` to choose which commands to recognize. With
`[]`, slash-prefixed input is ordinary message text.

## LlmConfigHost: configuration and discovery

The connection wizard uses this host for model discovery unless you provide
a separate discovery client. The chat view and composer don't consume it.

For a single profile, import `@jpahd/chatworks/connection-wizard` and
mount `cw-connection-wizard`. Provide `catalog`, `localEndpoints` and an
optional existing `profile` as properties. On `gc-profile-save`, the host
receives `{ profile, activate }` and decides whether to persist and activate
it. This event can carry an API key: use a trusted container and don't log
its detail. On `gc-profile-cancel`, dismiss the wizard without saving.

For just the connection test, set `wizard.discovery` to an object with a
`discoverModels` method. Leave it `undefined` to inherit the configuration
host, or use `null` to disable discovery even inside a host. Without a
client, users can pick catalog models or enter an ID without testing it.
Replacing the profile starts a fresh draft. Changing the endpoint or backend
clears the entered key; the wizard only falls back to the profile's key for
the original endpoint and backend. The host must enforce that same boundary
when deciding how to interpret an empty or masked key.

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
  model IDs and the provider name, or returns an error string. The wizard
  can request automatic discovery for HTTP loopback addresses with an
  empty key. Remote model discovery requires an explicit action.
  The host must still authorize the endpoint and any redirects.

## AuthHost: host-owned authentication views

No Chatworks component consumes this context directly. Supply it for your own
login/pairing shell if useful. The interface covers the Connect adapter's local
claim and SSH-pairing flows, not an authentication UI implemented by the library.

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
