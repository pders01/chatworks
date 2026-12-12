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
import {
  chatHostContext,
  llmConfigHostContext,
  type ChatHost,
  type LlmConfigHost,
} from "@jpahd/chatworks/host";
import { createConnectRpcHosts } from "@jpahd/chatworks/adapters/connect-rpc";
import "@jpahd/chatworks/chat-view";

@customElement("my-app")
export class MyApp extends LitElement {
  private hosts = createConnectRpcHosts(); // Same-origin; cookies included.

  @provide({ context: chatHostContext })
  private chatHost: ChatHost = this.hosts.chatHost;

  @provide({ context: llmConfigHostContext })
  private llmConfigHost: LlmConfigHost = this.hosts.llmConfigHost;

  override render() {
    return html`<cw-chat-view></cw-chat-view>`;
  }
}
```

`createConnectRpcHosts({ baseUrl: "https://api.example.com" })` selects another
base URL; `{ transport }` accepts a custom Connect transport. This entry needs
the protocol/Connect peers; a custom host need not use it.

Provide `RepoHost` for repository-backed suggestions/diff markers. `AuthHost` is
optional and no component consumes it directly. Hosts must enforce authorization,
bind requests to their original scope and avoid silently changing authority behind
stable provided objects. UI availability/read-only flags are not security controls.

## RepoHost: optional read-only Git access

Consumed by the composer (file/ref completion and previews) and chat view
(inline diff markers). Without it, repository
features are omitted rather than replaced with ambient reads.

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

Return an async iterable from `sendMessage(req, { signal })`. A reply can
include `started`, `token`, `thinking`, `toolCall`, `toolResult` and `cardHit`
chunks. End the stream with `done` and honor cancellation. For a custom
transcript, `applyMessageChunk` from `@jpahd/chatworks/chunk` updates a user
and assistant turn pair without mutating earlier snapshots.

`cw-chat-view` waits for the session list before opening `initialSessionId`.
Switching sessions aborts an active reply and discards late results, including
history reads and pending send confirmations. An abort is a request to the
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

## LlmConfigHost: configuration and discovery

Consumed by settings, connection wizard, composer model/profile completion and
chat view model/route availability checks. The host decides where configuration
lives and which discovery/network operations are authorized.

When the configuration host changes or the settings panel disconnects,
the panel discards pending edits and cached host data. A replacement host
gets a fresh read when the panel is open. Writes already dispatched to
the previous host can still complete.

The panel’s **reset defaults** action resets browser layout preferences and
modified entries in the `llm`, `chat`, and `session` groups after confirmation.
It leaves other host groups alone, including any group named `layout`.

When you confirm a remote send, the view rechecks the route and estimated
cost. A changed destination requires another submission. Editing the
submitted draft or replacing the configuration host invalidates pending
approval. Cancelling a retry, edit or regeneration leaves the transcript
and any unrelated draft intact. These checks guide the user; the host
must enforce routing and cost policy when it accepts the request.

The session header shows token totals, not a bill. The view estimates
remote sends from the draft and catalog rates. A missing rate contributes
zero to the calculation, which does **not** mean the call is free.
Once a remote route is approved, missing pricing alone won't trigger a new
prompt. The threshold defaults to USD 1; set `sessionMaxCostKey` to read a
positive USD threshold from a configuration entry. Exceeding it prompts
for confirmation rather than blocking the send.

The view tracks estimated costs from completed requests in memory using
reported usage and the rates selected for each request. Loading history
restores token counts, not past expenditure. A display-only `Turn.costLabel`
doesn't affect either calculation.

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
  An empty ID deactivates the current profile. The settings panel keeps
  a failed save open for retry and only requests activation after a
  successful save with a nonempty ID. Remove a profile with
  `deleteProfile({ id })`.
- **Catalog.** `getProviderCatalog({})` reads the cached catalog.
  Use `refreshProviderCatalog({})` to request an upstream refresh.
- **Discovery.** `discoverLocalEndpoints({})` checks loopback endpoints.
  `discoverModels({ baseUrl, apiKey })` asks the selected endpoint for
  model IDs and the provider name, or returns an error string. The wizard
  and panel can request automatic discovery for HTTP loopback addresses,
  with an empty key. Remote model discovery requires an explicit action.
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
