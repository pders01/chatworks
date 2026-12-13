# Workbench and extension contract

Use the switcher for navigation without registering views. Add a registry
when different parts of your application need to share commands or views.
An extension host is only needed to manage extension lifetimes.

## Choose a view

Give `cw-workbench-switcher` a list of choices. It emits `cw:view-selected`
with `{ id, region }`; the host decides whether to change the active view.
For ordinary content, update the page directly.

```ts
import "@jpahd/chatworks/workbench-switcher";

const switcher = document.createElement("cw-workbench-switcher");
switcher.views = [
  { id: "beds", title: "Garden beds" },
  { id: "water", title: "Watering schedule" },
];
switcher.selected = "beds";
const heading = document.createElement("h2");
heading.textContent = "Garden beds";
switcher.addEventListener("cw:view-selected", ({ detail }) => {
  switcher.selected = detail.id;
  heading.textContent = detail.id === "beds" ? "Garden beds" : "Watering schedule";
});
document.body.append(switcher, heading);
```

Use a unique ID for each choice. The switcher preserves array order and
accepts optional `icon` and `description` strings. Replace the array to
update it. Setting `views` to an array, even `[]`, ignores the registry.
With `views` undefined, the switcher lists visible views for the given
`region` (default `primary`) and calls `registry.openView()` before
announcing the selection. It never mounts content itself.

## Search commands without executing them

Use the palette when a shortcut or button should open a searchable list.
The browser manages modal focus and Escape. The host chooses how to act on
the selected ID.

```ts
import "@jpahd/chatworks/command-palette";

const palette = document.createElement("cw-command-palette");
palette.commands = [
  { id: "water", title: "Show watering schedule", category: "Garden" },
  { id: "beds", title: "Show garden beds", description: "See what's planted" },
];
const open = document.createElement("button");
open.textContent = "Find a command";
open.onclick = () => palette.show();
const result = document.createElement("output");
palette.addEventListener("cw:command-selected", ({ detail }) => {
  result.textContent = detail.id === "water" ? "Water on Friday" : "Beds: carrots and peas";
});
document.body.append(open, palette, result);
```

Supply unique IDs in display order. Search matches title, category,
description and ID. Arrow keys move the highlight; Enter chooses it.
`cw:command-selected` bubbles across shadow boundaries. Call
`event.preventDefault()` during selection to keep the palette open.
The palette does not call `run` on supplied objects or look up IDs elsewhere.

An empty `commands` array offers no choices. Set it to `undefined` to use
the registry instead. A successful registry command emits
`cw:command-executed` with `{ id }` and closes. Failure emits
`cw:command-error` with `{ id, error }` and leaves the palette open.
Closing via `close()`, Escape, the backdrop or the Close button emits
`cw:palette-closed`. Closing does not cancel application work. Results
from a previous opening, registration or registry do not control a new one.

## Mount a renderer

For a heading or a block of text, ordinary DOM updates are enough. Use
`cw-workbench-view` when switching views also means setting up and
tearing down listeners, a custom element or another renderer.

```ts
import "@jpahd/chatworks/workbench-view";

const view = document.createElement("cw-workbench-view");
view.view = {
  id: "watering",
  mount(surface, signal) {
    const button = document.createElement("button");
    button.textContent = "Mark as watered";
    button.addEventListener("click", () => {
      button.textContent = "Watered";
      button.disabled = true;
    }, { signal });
    surface.append(button);
  },
};
document.body.append(view);
```

The `view` object identifies a mount. Reuse it across unrelated updates.
A **new object**, even with the same ID, gets a fresh surface. Assign `null`
to clear the surface or `undefined` to use `registry` and `viewId`.

The element aborts the signal and removes the old surface when the renderer
changes or the element disconnects. For async setup, check the signal before
publishing results outside the surface. You can also return a cleanup function
or an object with `dispose()`, directly or through a promise. Late cleanup
runs without affecting the replacement view. A current mount failure clears
the surface and emits `cw:view-error` with `{ viewId, error }`. Replace the
renderer to retry. Only supply trusted code.

## Register views and commands

A registry helps when several controls can open the same view. Here the
switcher and a command both change the active view. The host listens for
registry changes so the content follows either route.

The extension groups the two views and command for cleanup. Its state stays
in memory by default. If you don't need an extension lifetime, call
`registry.registerView()` and `registry.registerCommand()` directly and
dispose the returned handles yourself.

```ts
import { WorkbenchExtensionHost, WorkbenchRegistry } from "@jpahd/chatworks/workbench";
import "@jpahd/chatworks/workbench-view";
import "@jpahd/chatworks/workbench-switcher";
import "@jpahd/chatworks/command-palette";

const registry = new WorkbenchRegistry();
const extensions = new WorkbenchExtensionHost(registry);
await extensions.activate({
  id: "garden",
  activate(context) {
    context.registerView({
      id: "beds", title: "Garden beds",
      mount(surface) { surface.textContent = "Beds: carrots and peas"; },
    });
    context.registerView({
      id: "water", title: "Watering schedule",
      mount(surface) { surface.textContent = "Water on Friday"; },
    });
    context.registerCommand({
      id: "water.open", title: "Show watering schedule",
      run() { context.openView("water"); },
    });
  },
});

const switcher = document.createElement("cw-workbench-switcher");
const palette = document.createElement("cw-command-palette");
const view = document.createElement("cw-workbench-view");
switcher.registry = palette.registry = view.registry = registry;
const open = document.createElement("button");
open.textContent = "Find a command";
open.onclick = () => palette.show();

const sync = () => { view.viewId = registry.activeView("primary"); };
registry.addEventListener("cw:workbench-change", sync);
registry.openView("beds");
document.body.append(switcher, open, palette, view);

async function dispose() {
  registry.removeEventListener("cw:workbench-change", sync);
  for (const element of [switcher, open, palette, view]) element.remove();
  await extensions.deactivateAll();
}
```

Call `dispose()` when removing the workspace. Separate regions have their
own active IDs. To follow another region, set `switcher.region` and use
the same name in `registry.activeView(region)`.

## Author an extension

An extension is a plain JavaScript object. The activation context owns everything
registered through it and removes those registrations when the extension is
deactivated.

```js
export const id = "example.kanban";
export const name = "Example board";

export function activate(context) {
  context.registerView({
    id: "example.kanban.board",
    title: "Board",
    icon: "▦",
    region: "primary",
    mount(container) {
      const board = document.createElement("example-kanban");
      board.columns = context.storage.get("columns", ["Backlog", "Doing", "Done"]);
      board.assistant = context.services.tryGet("acme.assistant");
      container.append(board);

      const save = (event) => context.storage.set("columns", event.detail.columns);
      board.addEventListener("columns-changed", save);
      return () => board.removeEventListener("columns-changed", save);
    },
  });

  context.registerCommand({
    id: "example.kanban.open",
    title: "Open board",
    category: "Board",
    run() {
      context.openView("example.kanban.board");
    },
  });

  // Host-defined extension point: Chatworks stores and orders the values but
  // does not impose their schema or render them.
  context.contribute("acme.project-actions", {
    id: "example.kanban.create-card",
    value: { label: "Create card", command: "example.kanban.create-card" },
  });
}
```

Extension modules may instead default-export a `WorkbenchExtension` object.
`extensionFromModule()` normalizes either form for loaders.

## Contract

### Views

A `WorkbenchView` has a stable `id`, title, optional region/order/icon/description,
and a `mount(container, context)` function. Mount may be async and may return a
`Disposable` or cleanup function. `cw-workbench-view` guarantees cleanup when the
view changes, disappears, fails activation, or disconnects. Async mounts that
finish after navigation are immediately disposed.

Use a custom element as the normal view boundary. `customElementView()` is a
small helper for this case. Extensions may use another renderer internally, but
they own its dependencies, DOM, and teardown.

### Commands

Commands have a stable ID and async-capable `run()` function. Invoke them through
`registry.executeCommand()` so availability and extension ownership remain
consistent. The command palette searches titles, categories, descriptions, and
IDs.

### Services

`WorkbenchServiceCollection` is the host capability boundary. Service IDs and
interfaces belong to the embedding product. Extensions should feature-detect
optional capabilities with `services.tryGet()` and use `services.get()` only for
required capabilities. Services are not a security boundary: loaded extension
code has the same browser authority as the host page.

### Context and visibility

Views, commands, and contributions can define a `when(context)` predicate. Hosts
update primitive context values with `registry.setContext()`. Predicates are
reevaluated for reads and registry changes; a hidden active view is closed.

### Contributions

`registry.contribute(point, contribution)` supports arbitrary host-owned
extension points without growing Chatworks around every workflow concept. A host
might define points for inspectors, entity actions, assistant context providers,
canvas tools, card renderers, or status items. The host publishes the schema and
renders `registry.contributions(point)`.

### State and lifecycle

`context.storage` stores JSON values under the extension ID. Each activation
starts with fresh in-memory storage by default. In the board example, columns
survive switching views but reset when the extension is reactivated.
Omitting the backend, passing `undefined` or passing `null` never accesses
browser storage or changes previously saved values.

To keep state across activations, pass a `Storage` backend as the second
argument. For example, `new WorkbenchExtensionHost(registry, window.localStorage)`
opts into the previous behavior and reuses existing keys. If the browser
might block access, read `window.localStorage` inside a `try` block and
pass `null` if that lookup throws. Keep sensitive data out of browser
storage. This choice controls only `context.storage`; it does not restrict
what trusted extensions can do on the page.

Register through the context helpers, not directly on the shared registry,
to tie registrations to this activation. Push other resources onto
`context.subscriptions` while active. Cleanup runs in reverse order,
including resources added after activation returned, then the host calls
the extension's `deactivate()` hook.

The host can deactivate an extension during async setup. That immediately
retires the context and releases known resources, without waiting for
setup or cancelling external work. A cleanup returned later runs as soon
as setup finishes. A retired context's registration, navigation and command
helpers throw or reject even if another activation now uses the same ID.
This does not revoke direct access to shared services or the registry.

## Design rules

- Keep domain data and backend calls in host services, not global singletons.
- Pass data into custom elements through properties and report user intent with
  composed DOM events.
- Treat extension IDs, view IDs, command IDs, and contribution IDs as durable API.
- Do not put complete workflow state in a contribution descriptor; contribute a
  renderer/action and keep state in its owning service.
- Load only trusted extension code. An extension can access the page, storage,
  network, and every service supplied to it.
