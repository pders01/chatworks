import { afterEach, expect, test } from "bun:test";
import { WorkbenchRegistry } from "../../lib/workbench.js";
import { CwCommandPalette } from "./command-palette.js";

afterEach(() => document.body.replaceChildren());

async function open(registry: WorkbenchRegistry) {
  const palette = new CwCommandPalette();
  palette.registry = registry;
  document.body.append(palette);
  palette.show();
  await palette.updateComplete;
  const input = palette.shadowRoot!.querySelector("input")!;
  const option = () => palette.shadowRoot!.querySelector<HTMLButtonElement>('[role="option"]')!;
  const enter = (init: KeyboardEventInit = {}) =>
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", ...init }));
  return { palette, input, option, enter };
}

test("supplied results never execute a registered command or a choice's own callback", async () => {
  const registry = new WorkbenchRegistry();
  let runs = 0;
  const command = {
    id: "same",
    title: "Registered",
    run() {
      ++runs;
    },
  };
  registry.registerCommand(command);
  const { palette, enter, option } = await open(registry);
  const previous = option();
  const requests: string[] = [];
  palette.addEventListener("cw:command-selected", (event) => {
    requests.push(event.detail.id);
    event.preventDefault();
  });
  palette.commands = [{ ...command, title: "Local" }];
  previous.click();
  enter();
  await palette.updateComplete;
  previous.click();
  enter({ isComposing: true });
  enter({ keyCode: 229 });
  expect(requests).toEqual([]);
  enter();
  expect(requests).toEqual(["same"]);
  expect(palette.open).toBe(true);
  palette.commands = [];
  await palette.updateComplete;
  expect(option()).toBeNull();
  expect(runs).toBe(0);
});

test("reusing a command ID does not retarget a stale click or Enter", async () => {
  const registry = new WorkbenchRegistry();
  let runs = 0;
  const command = {
    id: "next",
    title: "Next",
    run() {
      ++runs;
    },
  };
  const old = registry.registerCommand(command);
  const { palette, option, enter } = await open(registry);
  const stale = option();
  old.dispose();
  registry.registerCommand(command);
  stale.click();
  enter();
  await palette.updateComplete;
  stale.click();
  enter();
  expect(runs).toBe(0);
  option().click();
  expect(runs).toBe(1);
});

test("a previous execution cannot close or report an error to a replacement session", async () => {
  for (const mode of ["reopen", "client", "reconnect", "reregister"]) {
    const registry = new WorkbenchRegistry();
    let resolve!: () => void;
    const deferred = new Promise<void>((r) => (resolve = r));
    let count = 0;
    const registration = registry.registerCommand({
      id: "old",
      title: "Old",
      async run() {
        ++count;
        await deferred;
        if (mode === "client" || mode === "reconnect") throw new Error("old error");
      },
    });
    const { palette, enter } = await open(registry);
    const events: string[] = [];
    for (const name of ["cw:command-executed", "cw:command-error"])
      palette.addEventListener(name, () => events.push(name));
    enter();
    enter();
    expect(count).toBe(1);
    if (mode === "client") palette.registry = new WorkbenchRegistry();
    if (mode === "reconnect") {
      palette.remove();
      document.body.append(palette);
    }
    if (mode === "reopen") {
      palette.close();
      palette.show();
    }
    if (mode === "reregister") {
      registration.dispose();
      registry.registerCommand({ id: "old", title: "Again", run() {} });
    }
    await palette.updateComplete;
    resolve();
    await new Promise((r) => setTimeout(r, 0));
    expect(palette.open).toBe(true);
    expect(events).toEqual([]);
    expect(palette.shadowRoot!.querySelector('[role="alert"], [disabled]')).toBeNull();
    palette.remove();
  }
});
