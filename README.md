# Chatworks

Composable Lit components for chat, source reading, and extension-based
workspaces. Use individual components or compose them into a host-owned
application; Chatworks does not own your backend, repository access, or routing.

## Install and use

```sh
npm install @jpahd/chatworks
```

The default entry needs only Lit 3 and `@lit/context` as peers. You can
supply your own chat host without installing git-chat or Repokit packages.

- For `/adapters/connect-rpc` or `/transport`, install `@connectrpc/connect`,
  `@connectrpc/connect-web`, `@bufbuild/protobuf` and `@jpahd/git-chat-protocol`.
- For `/proto/*` alone, you need only the protocol package and Protobuf.
- The experimental source-reading entries use additional peers listed below.

**This checkout contains unreleased source-reading features.** Building it
currently requires a matching bundle of unpublished Repokit packages; see
[contributing](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md).
An existing registry release does not necessarily contain these entries.

A standalone chat turn needs no transport:

```ts
import "@jpahd/chatworks/chat-turn";
import { MessageRole } from "@jpahd/chatworks/chat-types";

const turn = document.createElement("cw-chat-turn");
turn.turn = { id: "example", role: MessageRole.ASSISTANT, content: "Ready for review." };
document.body.append(turn);
```

Importing a component entry registers its custom element. Pass objects through
JavaScript properties, not serialized attributes. Components report user actions
through DOM events; event names and payloads depend on the component.

## Entry points

Use the narrowest entry that fits. Every path below follows
`@jpahd/chatworks` and resolves to compiled ESM and TypeScript declarations.

- **Primitives.** `/combobox` accepts suggestions or free text.
  `/loading-indicator` and `/toast` display progress and notifications.
- **Chat.** Render one message with `/chat-turn` or a transcript with
  `/message-list`. Build a custom turn from `/attachment`,
  `/thinking-disclosure` and `/tool-event`. Use `/message-input` for plain
  drafts and a send button, `/composer` for attachments and completions,
  or `/session-sidebar` for session navigation.
- **Repository.** Give `/diff-view` a patch string. For browsing, history or
  notes, choose one of the three experimental entries below.
- **Settings.** `/layout-preferences` edits widths and font size without
  changing your document or saving anything. The host chooses how to apply edits.
- **Workbench.** Pass choices to `/workbench-switcher` and `/command-palette`
  or register views and commands with `/workbench`. Use `/workbench-view`
  when content needs a mount and cleanup lifecycle. Extension state stays
  in memory per activation unless you supply a `Storage` backend.
- **Chat view.** Use `/chat-view` to coordinate sessions and streaming with
  [injected hosts](docs/host-contract.md). Supply your own model picker in
  the `controls` slot. Your application handles credentials and discovery.

### Helpers and integrations

- **Chat data:** `/chat-types`, `/events`, `/chunk`, `/attachments` and
  `/slash`. Slash commands are opt-in: `cw-composer` and `cw-chat-view`
  treat slash-prefixed text as messages unless you supply `slashCommands`.
  The plural `/attachments` reads files; `/attachment` displays one.
- **Presentation:** `/markdown`, `/highlight`, `/diff` and `/commit-graph`.
  `/clipboard` reports the result through `gc:toast`. To display it, import
  `/toast` explicitly and mount `cw-toast`, or handle the event yourself.
- **Catalog:** `/catalog` formats the providers and models you supply for native
  selects or `/combobox`. Your application decides which are available.
- **Services:** supply a chat host and optional file mentions through `/host`.
  A `RepoHost` needs only `listTree`; previews are optional. The
  `/adapters/connect-rpc` entry also exposes Git history, configuration
  and authentication operations for applications.
  `/transport` provides direct same-origin clients. `/proto/auth`,
  `/proto/chat` and `/proto/repo` expose wire types and descriptors.

The default import registers the nonexperimental components and re-exports
host contracts and common helpers. Use individual entries for fewer registrations.
Import `createConnectRpcHosts` and the `ConnectRpcHosts` type from
`@jpahd/chatworks/adapters/connect-rpc` when connecting to git-chat.

The `/proto/*` entries forward canonical `@jpahd/git-chat-protocol` descriptors
without copying/wrapping them; git-chat owns the Go wire schema.

### Experimental source reading

Import each feature explicitly. None is included in the default barrel:

- [`/repository-ui`](docs/repository-ui.md) registers four file controls.
  Import `/file-picker`, `/file-tabs`, `/repository-tree` or `/source-preview`
  for one element. `/source-preview-controller` and `/file-tab-drag-controller`
  register none. No Repokit runtime is needed.
- [`/annotation-card`](docs/source-annotations.md) displays one supplied note
  and its optional placement. No annotation client is required.
- [`/annotation-provenance`](docs/source-annotations.md) shows just the original
  target, current placement and optional quote beside your own note markup.
- [`/source-annotations`](docs/source-annotations.md) references
  `@jpahd/source-annotations/contracts` for types, not its Node service.
  Supply just `list` to browse notes; creation, updates and deletion are optional.
- [`/commit-list`](docs/commits-reader.md) displays supplied commit summaries
  and emits selection requests without a provider or Repokit dependency.
- [`/commits-reader`](docs/commits-reader.md) uses `@jpahd/commits-core` for shared
  contracts and runtime state.

## Host responsibilities

`cw-chat-view` calls `ChatHost.sendMessage` directly, including for retries and
edits. Neither the view nor the Connect adapter prompts before sending. If
your application requires approval or limits spending, enforce that policy
before forwarding requests. See [host contracts](docs/host-contract.md).

Chat components consume host capabilities through `@lit/context`; source-reading
components accept explicit clients/providers. Hosts own authentication, repository
scope, immutable snapshot resolution, persistence and navigation. UI read-only
state and event provenance do not replace backend authorization or revision checks.

Repokit owns headless Git/annotation services and neutral contracts/state; its
packages do not depend on Chatworks or Lit. Native Node libraries and RPC bridges
are alternative host implementations.
git-chat is an optional Go backend, not a prerequisite for transport-free UI. Its
schema supplies the existing auth/chat/repository protocol; it does not currently
provide annotation RPC. No component automatically uploads private notes.

## Guides

The [documentation site](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md#documentation)
starts with a single message, then shows how to choose a component or
connect a host. Screenshots from Storybook illustrate both color schemes. It includes these same guides and a searchable API reference for
the compiled public entries. Storybook shows the components in use.

- [Host contracts](docs/host-contract.md): injecting chat and repository
  capabilities and using the optional Connect adapter.
- [Workbench](docs/workbench.md): extension-owned views, commands and services.
- [Styling](docs/styling.md): browser-default presentation, CSS parts and trusted
  syntax highlighting.
- [Repository UI](docs/repository-ui.md), [source annotations](docs/source-annotations.md)
  and [Commits reader](docs/commits-reader.md): optional source-reading APIs.

No theme or global stylesheet is required. Set typography and `color-scheme`
on the document or a wrapper. Use [CSS parts](docs/styling.md) for individual
controls and test the result in your page.

## Development

See [contributing](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md)
for artifact setup, Storybook, and verification commands. Storybook demonstrates
current components and host-owned compositions using synthetic data, without a
live backend. The catalog supports light/dark previews and automated axe checks.

## License

MIT
