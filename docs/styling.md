# Styling Chatworks

No stylesheet or theme provider is required. Start with the document.
Components inherit its typography, text color and color scheme. With no
author CSS, that means the browser's default typeface, not a font chosen by
Chatworks. To use the system font and follow the user's preferred scheme:

```css
:root {
  font: 1rem/1.5 system-ui, sans-serif;
  color-scheme: light dark;
}
```

Set these properties on a wrapper instead to affect only its descendants.
Native controls inside components inherit typography but retain platform colors
and interaction states. Set `accent-color` on an ancestor for controls
that support it, such as range inputs. Code and revision IDs can use a
monospace face. Popups need opaque backgrounds and use system colors.

The library supplies layout, spacing, control target sizes, focus indicators
and distinctions such as selected rows and added or deleted lines. For
custom separators and secondary text, set `--cw-border-color` and
`--cw-muted-color` on a wrapper. Check contrast against your background
in both schemes. For more specific changes, use the parts below.

## Mix components with native controls

Chatworks doesn't style the rest of the page. A search field next to a
commit list or a button below a diff can still use the browser's smaller
control font. To align them with the source preview's actions, give the
surrounding section a `review` class and style its own controls:

```css
.review {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}

.review > :is(h1, h2, p) {
  margin: 0;
}

.review > button {
  justify-self: start;
}

.review :is(button, input[type="search"]) {
  box-sizing: border-box;
  font: inherit;
  max-inline-size: 100%;
  min-block-size: 2.25rem;
}

@media (pointer: coarse) {
  .review :is(button, input[type="search"]) {
    min-block-size: 2.75rem;
  }
}
```

The grid sets the space **between** elements. Each component handles its
own internal spacing. The selectors above don't cross shadow boundaries,
and the controls keep their native appearance.

## CSS parts

Shadow-DOM elements that need presentation expose a `part` matching their
semantic class name. These names are public API. Repeated elements share a part,
and an element can expose several tokens:

```html
<!-- conceptual rendered shapes -->
<li part="option active">…</li>
<div part="line addition">…</div>
<div part="toast error">…</div>
```

Style base and state tokens independently:

```css
cw-combobox::part(input) {
  color: var(--app-text);
  background: var(--app-surface);
  border: 1px solid var(--app-border);
}

cw-combobox::part(active) {
  background: var(--app-selected);
}

cw-diff-view::part(addition) {
  background: var(--app-diff-addition);
}
```

Common groups include:

- attachment: `attachment-chip`, `is-image`, `is-file`, `removable`,
  `attachment-thumb`, `attachment-glyph`, `attachment-meta`, `attachment-name`,
  `attachment-size`, and `attachment-remove`;
- message input: `form`, `input`, `hint` and `send`;
- composer: `composer`, `composer-inner`, `input`, `mention-picker`,
  `mention-list`, `mention-item`, `slash-list`, `slash-item`, `attachment`,
  `attachment-strip`, `send`, `stop`, and `command-help`;
- tool events: `tool-event`, `running`, `done`, `error`, `tool-event-head`,
  `tool-dot`, `tool-name`, `tool-summary`, `tool-caret`, `tool-body`,
  `tool-body-label`, `tool-body-pre`, and `is-error`;
- thinking disclosures: `thinking-block`, `is-streaming`, `thinking-head`,
  `thinking-label`, `thinking-caret`, and `thinking-body`;
- chat turns: `turn`, `user`, `assistant`, `system`, `turn-label`, `turn-model`,
  `turn-actions`, `body`, `md`, `cursor`, `token-info`, `turn-attachments`,
  `turn-warnings`, and nested primitive parts;
- messages: `messages`, `turn-action`, `primary`, `edit-input`, `edit-actions`,
  chat-turn parts, thinking-disclosure parts, tool-event parts, and attachment
  parts;
- layout preferences: `setting-row`, `setting-label`, `setting-control` and
  `setting-value` are available on both the standalone editor and settings panel;
- session sidebar: `new`, `plus`, `session-filter`, `sidebar-label`, `sessions`,
  `sidebar-empty`, `sess-row`, `sess`, `selected`, `sess-title`, `sess-meta`,
  `rename-input`, `sess-pin`, `pinned`, `sess-delete` and `confirming`;
- settings: controls expose their semantic names plus state tokens such as
  `active` and `danger`;
- commit list: `list`, `commit`, `graph`, `message`, and `byline`;
- annotation card: `item`, `header`, `placement`, `body`, `provenance`, and `original`;
- annotation provenance: `placement`, `provenance`, and `original`;
- diffs: `viewport`, `diff`, `file`, `hunk`, `line`, `addition`, `deletion`,
  `gutter`, `marker`, `code`, `word-add`, and `word-del`;
- overlays and feedback: `backdrop`, `palette`, `command`, `toast`, `info`,
  `success`, `warn`, `error`, `icon`, and `close`;
- workbench: `navigation`, `item`, `active`, `mount`, `surface`, `empty`,
  `loading`, and `error`.

Composed components forward relevant nested parts with `exportparts`. Styling a
part on `<cw-chat-view>` therefore reaches its session list, message list, and
composer. Style children in the `empty-state` slot in your own document.
Lower-level components can also be imported and styled directly.

For example, match a sidebar's search field to its surroundings and use
tabular figures for message counts. The `selected` part is on the session
button; `pinned` and `confirming` are on the pin and delete buttons.

```css
cw-session-sidebar::part(session-filter) {
  color: inherit;
  background: transparent;
  border: 1px solid currentColor;
}

cw-session-sidebar::part(sess-meta) {
  font-variant-numeric: tabular-nums;
}
```

Give the chat view a bounded height so its transcript can scroll. At 768px
of available width or less, the Sessions button (`drawer-toggle`) opens the
sidebar over the chat pane, not the surrounding page. The button occupies
its own row above the pane. Escape, the backdrop and session selection
close the sidebar and return focus to the button.

## Composition slots

`cw-message-input` and `cw-composer` accept a `controls` slot above the
textbox. Use `type="button"` for actions that should not submit an outer
form. The host owns the labels, listeners and disabled state of these controls.

`<cw-chat-turn>` accepts caller-owned controls in its `actions` slot.
The `body` slot replaces the rendered message body. `cw-message-list` uses
these slots for its buttons and editor.

To replace just the speaker name on an individual turn, append an inline
element such as `<span slot="speaker">Local lookup</span>` directly to
`cw-chat-turn`. Style that element in your document. The `turn-label` part
still groups the name and any model metadata. Remove the element to show
the current role name again.

## Syntax presentation

In `cw-diff-view`, set `showMetadata = true` to include Git file headers and
object IDs in unified and split views. The default hides those lines but
keeps mode changes, renames and binary notices. For syntax colors in split
view, return a `code` element with one `.line` wrapper per source line.
If the line count doesn't match, the split table uses escaped text instead.

The default highlighter escapes code and wraps each line without inline styles.
Applications may install a trusted renderer explicitly:

```ts
import { setSyntaxHighlighter } from "@jpahd/chatworks/highlight";

setSyntaxHighlighter((code, language) => renderTrustedCode(code, language));
```

A host renderer can expose syntax parts in its returned HTML, for example
`part="syntax-token syntax-keyword"`. Chatworks preserves `part` and `class`
when sanitizing markdown but strips inline styles, scripts, frames, and event
handlers. Applications should attach syntax presentation to the exposed parts.
