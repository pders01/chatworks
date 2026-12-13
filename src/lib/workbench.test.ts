import { describe, expect, test } from "bun:test";
import {
  WorkbenchExtensionHost,
  type WorkbenchExtensionContext,
  WorkbenchRegistry,
  WorkbenchStorage,
  extensionFromModule,
} from "./workbench.js";

describe("WorkbenchRegistry", () => {
  test("registers, orders, opens, and disposes views", () => {
    const registry = new WorkbenchRegistry();
    const later = registry.registerView({
      id: "example.later",
      title: "Later",
      order: 20,
      mount() {},
    });
    registry.registerView({
      id: "example.first",
      title: "First",
      order: 10,
      mount() {},
    });

    expect(registry.views().map((view) => view.id)).toEqual(["example.first", "example.later"]);
    registry.openView("example.later");
    expect(registry.activeView()).toBe("example.later");
    later.dispose();
    expect(registry.activeView()).toBe("");
  });

  test("applies context predicates to views, commands, and contributions", () => {
    const registry = new WorkbenchRegistry();
    const whenReady = (context: ReadonlyMap<string, unknown>) => context.get("ready") === true;
    registry.registerView({ id: "example.view", title: "View", when: whenReady, mount() {} });
    registry.registerCommand({ id: "example.run", title: "Run", when: whenReady, run() {} });
    registry.contribute("cards", { id: "example.card", value: { title: "Card" }, when: whenReady });

    expect(registry.views()).toHaveLength(0);
    expect(registry.commands()).toHaveLength(0);
    expect(registry.contributions("cards")).toHaveLength(0);
    registry.setContext("ready", true);
    expect(registry.views()).toHaveLength(1);
    expect(registry.commands()).toHaveLength(1);
    expect(registry.contributions("cards")).toHaveLength(1);
  });

  test("executes commands with owner-scoped context and services", async () => {
    const registry = new WorkbenchRegistry();
    registry.services.provide("example.value", 42);
    registry.registerCommand(
      {
        id: "example.read",
        title: "Read",
        run(context, suffix) {
          return `${context.extensionId}:${context.services.get<number>("example.value")}:${suffix}`;
        },
      },
      "example.extension",
    );

    expect(await registry.executeCommand("example.read", "ok")).toBe("example.extension:42:ok");
  });

  test("rejects duplicate identifiers", () => {
    const registry = new WorkbenchRegistry();
    registry.registerView({ id: "example.view", title: "View", mount() {} });
    expect(() => registry.registerView({ id: "example.view", title: "Other", mount() {} })).toThrow(
      "already registered",
    );
  });
});

describe("WorkbenchExtensionHost", () => {
  test("default storage is fresh per activation without looking up browser storage", async () => {
    const original = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    let lookups = 0;
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get() {
        lookups++;
        throw new Error("Browser storage is blocked");
      },
    });
    try {
      const registry = new WorkbenchRegistry();
      for (const host of [
        new WorkbenchExtensionHost(registry),
        new WorkbenchExtensionHost(registry, undefined),
        new WorkbenchExtensionHost(registry, null),
      ]) {
        for (let i = 0; i < 2; i++) {
          await host.activate({
            id: "garden",
            activate({ storage }) {
              expect(storage.get("page", 0)).toBe(0);
              storage.set("page", 9);
              expect(storage.get("page", 0)).toBe(9);
            },
          });
          await host.deactivateAll();
        }
      }
      expect(lookups).toBe(0);
    } finally {
      if (original) Object.defineProperty(globalThis, "localStorage", original);
      else Reflect.deleteProperty(globalThis, "localStorage");
    }
  });

  test("an explicit backend reuses existing keys across activations and hosts", async () => {
    const key = "chatworks.workbench.garden.page";
    const entries = new Map([[key, "3"]]);
    const backend: Storage = {
      get length() {
        return entries.size;
      },
      key: (i) => [...entries.keys()][i] ?? null,
      getItem: (k) => entries.get(k) ?? null,
      setItem: (k, value) => {
        entries.set(k, value);
      },
      removeItem: (k) => {
        entries.delete(k);
      },
      clear: () => entries.clear(),
    };
    const host = new WorkbenchExtensionHost(new WorkbenchRegistry(), backend);
    await host.activate({
      id: "garden",
      activate({ storage }) {
        expect(storage.get("page", 0)).toBe(3);
        storage.set("page", 4);
      },
    });
    await host.deactivateAll();
    expect(entries.get(key)).toBe("4");

    const next = new WorkbenchExtensionHost(new WorkbenchRegistry(), backend);
    await next.activate({
      id: "garden",
      activate({ storage }) {
        expect(storage.get("page", 0)).toBe(4);
        storage.delete("page");
      },
    });
    await next.deactivateAll();
    expect(entries.has(key)).toBe(false);
  });

  test("owns and cleans up all extension registrations", async () => {
    const registry = new WorkbenchRegistry();
    const host = new WorkbenchExtensionHost(registry);
    let activationDisposed = false;
    await host.activate({
      id: "example.extension",
      activate(context) {
        context.registerView({ id: "example.view", title: "View", mount() {} });
        context.registerCommand({ id: "example.run", title: "Run", run() {} });
        context.contribute("cards", { id: "example.card", value: "card" });
        return () => {
          activationDisposed = true;
        };
      },
    });

    expect(host.ids()).toEqual(["example.extension"]);
    expect(registry.views()).toHaveLength(1);
    expect(registry.commands()).toHaveLength(1);
    expect(registry.contributions("cards")).toHaveLength(1);

    await host.deactivate("example.extension");
    expect(activationDisposed).toBe(true);
    expect(registry.views()).toHaveLength(0);
    expect(registry.commands()).toHaveLength(0);
    expect(registry.contributions("cards")).toHaveLength(0);
  });

  test("tracks commands and disposables added after activation in reverse order", async () => {
    const registry = new WorkbenchRegistry();
    const host = new WorkbenchExtensionHost(registry);
    const order: string[] = [];
    let saved!: WorkbenchExtensionContext;
    await host.activate({
      id: "late",
      activate(ctx) {
        saved = ctx;
        ctx.subscriptions.push({
          dispose() {
            order.push("first");
          },
        });
        return () => order.push("activation");
      },
      deactivate() {
        order.push("deactivate");
      },
    });
    saved.registerCommand({ id: "run", title: "Run", run() {} });
    saved.subscriptions.push({
      dispose() {
        order.push("last");
      },
    });
    await host.deactivate("late");
    expect(registry.command("run")).toBeUndefined();
    expect(order).toEqual(["last", "activation", "first", "deactivate"]);
    expect(() => saved.openView("another")).toThrow("no longer active");
    await expect(saved.executeCommand("run")).rejects.toThrow("no longer active");
  });

  test("deactivation during setup removes registrations before another activation takes the ID", async () => {
    const registry = new WorkbenchRegistry();
    const host = new WorkbenchExtensionHost(registry);
    let release!: () => void;
    const pending = new Promise<void>((resolve) => (release = resolve));
    let old!: WorkbenchExtensionContext;
    const view = { id: "main", title: "First", mount() {} };
    const first = host.activate({
      id: "same",
      async activate(ctx) {
        old = ctx;
        ctx.registerView(view);
        await pending;
        throw new Error("old failure");
      },
    });
    await host.deactivate("same");
    expect(registry.views()).toHaveLength(0);
    await host.activate({
      id: "same",
      activate(ctx) {
        ctx.registerView({ ...view, title: "Second" });
      },
    });
    expect(() => old.contribute("notes", { id: "stale", value: "stale" })).toThrow(
      "no longer active",
    );
    release();
    await expect(first).rejects.toThrow("old failure");
    expect(host.ids()).toEqual(["same"]);
    expect(registry.view("main")?.title).toBe("Second");
    await host.deactivateAll();
    expect(registry.views()).toHaveLength(0);
  });

  test("disposes a registration interrupted by its own change listener and late activation cleanup", async () => {
    const registry = new WorkbenchRegistry();
    const host = new WorkbenchExtensionHost(registry);
    const calls: string[] = [];
    let stop: Promise<void> | undefined;
    const interrupt = () => {
      registry.removeEventListener("cw:workbench-change", interrupt);
      stop = host.deactivate("one");
    };
    registry.addEventListener("cw:workbench-change", interrupt);
    await host.activate({
      id: "one",
      async activate(ctx) {
        ctx.registerCommand({ id: "test", title: "Test", run() {} });
        calls.push(String(registry.commands().length));
        return () => calls.push("released");
      },
    });
    await stop;
    expect(calls).toEqual(["0", "released"]);
    expect(host.ids()).toEqual([]);
  });

  test("deactivateAll ignores a replacement installed while another hook runs", async () => {
    const host = new WorkbenchExtensionHost(new WorkbenchRegistry());
    const first = { id: "first", activate() {} };
    await host.activate(first);
    await host.activate({
      id: "last",
      activate() {},
      async deactivate() {
        await host.deactivate("first");
        await host.activate(first);
      },
    });
    await host.deactivateAll();
    expect(host.ids()).toEqual(["first"]);
    await host.deactivateAll();
  });

  test("rolls registrations back when activation fails", async () => {
    const registry = new WorkbenchRegistry();
    const host = new WorkbenchExtensionHost(registry);
    await expect(
      host.activate({
        id: "example.broken",
        activate(context) {
          context.registerView({ id: "example.leak", title: "Leak", mount() {} });
          throw new Error("broken");
        },
      }),
    ).rejects.toThrow("broken");
    expect(registry.views()).toHaveLength(0);
    expect(host.ids()).toHaveLength(0);
  });
});

describe("WorkbenchStorage", () => {
  test("namespaces JSON state per extension", () => {
    const storage = new WorkbenchStorage("example");
    expect(storage.get("columns", ["todo"])).toEqual(["todo"]);
    storage.set("columns", ["todo", "done"]);
    expect(storage.get<string[]>("columns", [])).toEqual(["todo", "done"]);
    storage.delete("columns");
    expect(storage.get<string[]>("columns", [])).toEqual([]);
  });
});

describe("extensionFromModule", () => {
  test("normalizes a function-style module", () => {
    const activate = () => {};
    expect(extensionFromModule({ id: "example", activate }, { id: "fallback" })).toEqual({
      id: "example",
      name: undefined,
      version: undefined,
      activate,
      deactivate: undefined,
    });
  });
});
