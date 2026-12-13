---
title: Choose an integration
description: Decide whether to pass data directly, provide a host or connect a repository reader to git-chat.
---

A chat transcript, a file picker and a commit history can appear in the same
window without using the same service. Start with the data each view needs.

- **Display a message.** Give `/chat-turn` a turn object. To manage sessions
  and stream replies, use `/chat-view` with a [chat host](/guides/host-contract/).
- **Browse files.** Pass [scoped clients](/guides/repository-ui/) to
  `/repository-ui`. It needs no Repokit runtime.
- **Read history.** Give `/commits-reader` a [CommitsProvider](/guides/commits-reader/).
  The reader uses `@jpahd/commits-core` for both types and state.
- **Annotate a selection.** Give `/source-annotations` an
  [annotation client](/guides/source-annotations/) and the source it describes.
  The panel uses types from `@jpahd/source-annotations/contracts`, not the Node service.
- **Switch between views.** Use `/workbench` to register
  [views and commands](/guides/workbench/) and manage their lifetime.

The file browser, history reader and annotation panel each have their own
entry point. Importing `@jpahd/chatworks` alone doesn't register them or
load the Connect adapter. The only required peers are Lit 3 and `@lit/context`.

## When your application has a local checkout

[Repokit](https://github.com/pders01/repokit) provides libraries for working
with Git in Node.js. Keep native Git and filesystem calls in the trusted
process that owns the checkout. Expose only the reads the browser needs.
For example, after a file search, use the returned commit ID when opening
a result. Resolving the branch again could show a different file.

The host must implement the bridge. A local repository service isn't a
ready-made Commits provider. The provider also needs to keep pagination on
one revision and report refused or incomplete reads.

## When git-chat owns the checkout

[git-chat](https://github.com/pders01/git-chat) is a Go service. It doesn't
serve these components. There are two separate ways to use its Connect API:

- [`createConnectRpcHosts`](/api/adapters/connect-rpc/functions/createconnectrpchosts/) from `@jpahd/chatworks/adapters/connect-rpc`
  returns `chatHost` and `repoHost` for the two component contexts. Call
  `llmConfigHost` and `authHost` directly from your application if needed.
  This entry and `/transport` require `@connectrpc/connect`,
  `@connectrpc/connect-web`, `@bufbuild/protobuf` and
  `@jpahd/git-chat-protocol`. The composer's `RepoHost` needs only `listTree`.
  The adapter's `ConnectRepoHost` also offers Git reads to your application.
  Neither replaces a file browser client or history provider.
- Repokit's `@jpahd/commits-adapters/git-chat` supplies the history
  provider for [`portable-commits-reader`](/api/commits-reader/classes/portablecommitsreader/).
  It uses only `ListBranches`, `ListCommits` and `GetDiff`.
  Give it the authorized server repository ID. The local scope key helps
  reject stale results; it doesn't grant access.

A branch and a tag can both be called `main`. Use the
[qualified ref](/protocol/proto/repo/type-aliases/branch/#fullref)
(`refs/heads/main` or `refs/tags/main`) for selection. Resolve it to a
commit before requesting the first page, then reuse it for later pages. A tag object ID isn't necessarily
a commit ID.

The server owns the Protobuf schemas. Repokit's `@jpahd/git-chat-protocol`
contains the generated TypeScript descriptors. The Chatworks `/proto/auth`,
`/proto/chat` and `/proto/repo` imports reexport those objects. Use one copy
of the protocol package, Protobuf and Connect. See the [API reference](/api/overview/)
for component exports and the [protocol reference](/protocol/overview/)
for wire types.

## Where private notes go

git-chat has no annotation RPC. Its knowledge cards are separate from
Repokit's private source notes. To show notes, bind a client to the
authorized repository and author. Keep the original commit and selection
when a note moves on screen. Check the note revision before saving edits.
Rendering a note doesn't select it for an agent prompt.
