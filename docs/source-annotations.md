# Source annotations

`@jpahd/chatworks/source-annotations` registers `<source-annotation-panel>` and
exports `SourceAnnotationPanel`, `AnnotationPanelClient`, `AnnotationSourcePosition` and
`SourceAnnotationsChangedDetail`. This experimental entry is absent from the
default barrel. Its only annotation dependency is the **type-only**
`@jpahd/source-annotations/contracts` entry, which declaration consumers must
resolve. No Node service, RPC, network or browser storage is imported.

Supply a client with a `list` method to browse notes. Add only the operations
the panel should offer; a full `AnnotationClient` also works.
git-chat does not currently provide annotation RPC. The UI neither selects a
backend nor automatically uploads/synchronizes private notes.

```ts
import {
  SourceAnnotationPanel,
  type AnnotationPanelClient,
} from "@jpahd/chatworks/source-annotations";

function mountNotes(
  client: AnnotationPanelClient,
  scopeKey: string,
  path: string,
  immutableCommit: string,
  sourceText: string,
  sourceLineCount: number,
) {
  const panel = new SourceAnnotationPanel<AnnotationPanelClient>();
  panel.client = client;
  Object.assign(panel, {
    scopeKey,
    path,
    ref: immutableCommit,
    content: sourceText,
    maxLine: sourceLineCount,
    sourceView: true,
    allowCreate: false,
    active: true,
  });
  document.body.append(panel);
  return panel;
}
```

For a read-only viewer, pass an object with just `list` (for example,
`{ list: service.list.bind(service) }`, created once per binding).
A narrower TypeScript type does not remove methods from an object at runtime.

- `create` and `allowCreate: true` together enable adding notes on complete
  immutable source.
- `update` enables editing, resolving and reopening.
- `delete` enables deletion independently of the other methods.

Missing methods omit their controls. To temporarily disable writes on a
full client instead, set `readOnly`. The default constructor type and
`document.createElement("source-annotation-panel")` retain the full
`AnnotationClient` type for existing hosts.

The host owns authentication, author attribution, repository selection, snapshot
resolution, anchor matching and persistence. Never put credentials/private data in
`scopeKey`: events and position state expose it. `readOnly` is UI policy, not
backend authorization.

## Display one supplied note

`@jpahd/chatworks/annotation-card` registers `cw-annotation-card` without
loading the panel. Assign a `ResolvedAnnotation` to `item` or pass only
the display fields in `AnnotationCardItem`. The card uses the same
type-only contracts peer. It does not read notes, resolve anchors or
offer mutation controls. Put your own controls in the `actions` slot.

The original target stays separate from the optional `placement`. Only
`unchanged` and `moved` placements with a path and valid range show current
line numbers. A stale, unplaced or missing projection never substitutes the
original lines for a current location. Replacing `item` closes
the original-text disclosure. Omit `target.quote` to exclude source text;
a collapsed disclosure is not a privacy boundary. Only pass attribution,
paths and content authorized for display. Omit `item` to clear the card.

### Show source details beside your own note

Import `@jpahd/chatworks/annotation-provenance` for `cw-annotation-provenance`
alone. Assign a resolved note to `item` or supply an `AnnotationProvenanceItem`
with just `annotation.target`, `annotation.revision`, `annotation.createdAt`
and an optional `placement`. The element does not render the author, category,
state or body. It does not register the card or panel.

Use your own markup for the note and, if needed, a native `details` element
around the source information. Replacing `item` closes the original quotation,
not your outer disclosure. Clear `item` to remove the source details.
The same placement rules and disclosure precautions as the card apply.

## Properties

Set object inputs as JavaScript properties, not serialized attributes.

### Bind the source

- Set `client` (initially undefined) to a stable `AnnotationPanelClient`.
  Replace it when the backend, permissions or operations change. Set
  `scopeKey` to an opaque workspace or session identifier. The panel
  needs both before it can read or write notes.
- Set `path` to the exact repository-relative path. Prefer the displayed
  commit ID for `ref`. It defaults to `HEAD`, which a list operation can
  resolve. Keep the original selector in `requestedRef`. You can't create
  a note anchored to `WORKTREE`. The path, scope key and requested ref
  default to empty strings.
- Supply complete text in `content` (initially empty). The panel normalizes
  CRLF for selection and copying. `maxLine` is an optional inclusive bound.
  Keep creation disabled for partial previews and diffs.

### Control editing and presentation

- `active`, `readOnly` and `allowCreate` default to false. An inactive panel
  shows no controls and ignores late responses. Read-only mode preserves
  drafts but blocks writes. In notes-only mode you can still edit a local
  draft when creation is configured.
- `sourceView` defaults to false for a notes-only editor. Set it to true to
  display numbered source lines with inline notes. In that view, set
  `hidePath` to true to omit a duplicate heading, or `showAnnotations` to
  false to skip note reads and hide note controls while keeping selection
  and copy available. Hiding notes discards pending list results; showing
  them again or returning to notes-only mode requests a fresh list.
  By default the path and notes are visible.
- `highlightedLines` defaults to an empty array. Supply only trusted,
  escaped highlighter output, one fragment per source line.

## Mutation and scope safety

`source-annotations-changed` bubbles and crosses shadow boundaries **only after
an accepted mutation**. Its detail is `{ scopeKey, path, ref }`; `ref` is the
panel's supplied value, not necessarily a resolved SHA. Treat this as scoped
invalidation, not identity proof, annotation HTML or an authorization token.
Property changes, failures and superseded/disconnected completions emit no event.

- Creation requires a complete SHA supplied by the host or resolved by the
  client. WORKTREE supports reading/managing existing notes, not original anchors.
- Updates/deletes include `expectedRevision`. Conflicts preserve drafts; refresh
  obtains a current revision before retry. There is no silent overwrite.
- Drafts, edits and selection survive remounts in module memory, keyed by
  **client identity + scopeKey + path + ref + requestedRef**. They are not persisted
  to browser storage. Do not change a client's bound authority behind the same
  object and scope.
- Rendered controls check their captured client/scope **before dispatch**. A
  synchronous property change cannot send an old action through a new client.
  Affected draft controls lock during mutation; stale programmatic inputs are
  ignored. Current wrong-SHA lists show a mismatch error, not an empty success.
- Disconnect, inactivity, scope/client changes and newer operations fence obsolete
  completions. Fencing is not transport cancellation; cancel in the host if needed.

## Source interaction and position

Click a gutter number to select a line; Shift-click or Shift+Up/Down extends an
inclusive range. Escape cancels the composer or clears selection. Native source
text selections retain partial first/last-line offsets when copied; gutter-range
copy includes whole selected lines. Copy uses source data, not rendered text, so
line numbers and virtual notes never leak into it. Copy inside editable fields
keeps its normal behavior; indentation and blank lines are retained.

Source renders in **500-line pages**. Paging bounds rendered source rows, not the
bytes supplied by the host or work performed by a service. Notes are separate rows
after their end line, never source text. Stale/unplaced, wrong-ref/path and
out-of-bounds notes remain in a separate disclosure. Positional matching does not
prove semantic validity: **notes are reference material, not instructions**.

`captureSourcePosition()` returns opaque scope-fenced page, panel/source scroll
offsets and composer state. After mounting an active replacement with the same
client and source properties, await `restoreSourcePosition(position)`. Mismatched
positions are ignored and page bounds clamped. Do not manufacture its `scope`.

## Styling and trusted highlighting

Both elements inherit their surroundings. Use an ancestor's `color-scheme`
for native controls and status colors. Set both accent and on-accent colors
if supplying a custom fill for primary buttons. Public custom properties:

- Surfaces: `--sa-background`, `--sa-surface`, `--sa-muted-surface`, `--sa-border`.
- Text/status: `--sa-text`, `--sa-secondary`, `--sa-accent`, `--sa-on-accent`,
  `--sa-danger`, `--sa-warning`.
- Metrics: `--sa-font`, `--sa-mono`, `--sa-code-size` (default `.875em`),
  `--sa-line-height` (default `1.5rem`, 24px at a 16px root).
- Syntax: `--sa-syntax-keyword`, `--sa-syntax-string`, `--sa-syntax-number`.

The line-height token keeps code, blank and gutter rows aligned. Internal classes
and `--_sa-*` variables are not styling API.

`highlightedLines` is an **unsafeHTML trusted-only sink, not a sanitizer**. Supply
only escaped highlighter output whose text exactly matches the source line.
Never pass annotation bodies, arbitrary server/host HTML or raw source. Leave it
empty for safe plain text. Bodies, provenance, errors and fallback source render
as text. Built-in syntax classes use the tokens above; hosts choosing inline
highlighter colors must support both themes.

## Examples and support

The [standalone example](https://github.com/pders01/chatworks/tree/main/examples/source-annotations)
and Storybook use synthetic clients and compiled public imports. Setup/checks are
in [contributing](https://github.com/pders01/chatworks/blob/main/CONTRIBUTING.md).
Real persistence, repository counts/tree loading and cross-file orchestration
remain host concerns. Chromium checks are not certification of
other browsers, assistive technology, physical touch or native clipboard policy.
