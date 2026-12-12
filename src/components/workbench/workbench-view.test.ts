import { describe, expect, test } from "bun:test";
import { WorkbenchRegistry } from "../../lib/workbench.js";
import { CwWorkbenchView } from "./workbench-view.js";

async function settle(view: CwWorkbenchView) {
  await view.updateComplete;
  await Promise.resolve();
  await view.updateComplete;
}

describe("cw-workbench-view", () => {
  test("direct mounts override a registry, retire by object identity and release late resources", async () => {
    const host = new CwWorkbenchView();
    const registry = (host.registry = new WorkbenchRegistry());
    registry.registerView({
      id: "same",
      title: "Fallback",
      mount(surface) {
        surface.textContent = "Registered";
      },
    });
    host.viewId = "same";
    const log: string[] = [];
    let finish!: () => void;
    const wait = new Promise<void>((resolve) => (finish = resolve));
    host.view = {
      id: "same",
      async mount(surface, signal) {
        log.push("first");
        signal.addEventListener("abort", () => log.push("aborted"));
        await wait;
        surface.textContent = "Obsolete";
        return () => log.push("late cleanup");
      },
    };
    document.body.append(host);
    await settle(host);
    expect(host.shadowRoot!.querySelector("[role=status]")).not.toBeNull();
    host.view = {
      id: "same",
      mount(surface) {
        log.push("second");
        surface.textContent = "Direct";
        return {
          dispose() {
            log.push("second cleanup");
          },
        };
      },
    };
    await settle(host);
    finish();
    await wait;
    await settle(host);
    registry.setContext("other", true);
    host.empty = "Nothing here";
    await settle(host);
    expect(log).toEqual(["first", "aborted", "second", "late cleanup"]);
    expect(host.shadowRoot!.textContent).toContain("Direct");
    expect(host.shadowRoot!.textContent).not.toContain("Obsolete");
    host.view = null;
    await settle(host);
    expect(host.shadowRoot!.textContent).toContain("Nothing here");
    host.view = undefined;
    await settle(host);
    expect(host.shadowRoot!.textContent).toContain("Registered");
    host.remove();
    expect(log.filter((x) => x === "second cleanup")).toHaveLength(1);
  });

  test("returning to a retired renderer before the next mount does not leave it loading", async () => {
    const host = new CwWorkbenchView();
    let finish!: () => void;
    let starts = 0;
    const first = {
      id: "one",
      mount() {
        if (++starts === 1) return new Promise<void>((resolve) => (finish = resolve));
      },
    };
    host.view = first;
    document.body.append(host);
    await settle(host);
    finish();
    host.view = null;
    await Promise.resolve();
    host.view = first;
    await settle(host);
    expect(starts).toBe(2);
    expect(host.shadowRoot!.querySelector("[role=status]")).toBeNull();
    host.remove();
  });

  test("a stale rejection is silent and a failed renderer is retried only when replaced", async () => {
    const view = new CwWorkbenchView();
    const errors: string[] = [];
    view.addEventListener("cw:view-error", (e) => errors.push(e.detail.viewId));
    let reject!: (reason: Error) => void;
    view.view = {
      id: "first",
      mount() {
        return new Promise<void>((_, fail) => (reject = fail));
      },
    };
    document.body.append(view);
    await settle(view);
    reject(new Error("late"));
    view.view = {
      id: "second",
      mount(surface) {
        surface.textContent = "partial";
        throw new Error("failed");
      },
    };
    await settle(view);
    view.empty = "changed";
    await settle(view);
    expect(errors).toEqual(["second"]);
    expect(view.shadowRoot!.textContent).not.toContain("partial");
    expect(view.shadowRoot!.querySelector("[role=alert]")!.textContent).toBe("failed");
    view.remove();
  });

  test("registry visibility can recover and a failed cleanup cannot strand the next view", async () => {
    const view = new CwWorkbenchView();
    const registry = (view.registry = new WorkbenchRegistry());
    view.viewId = "gated";
    const register = () =>
      registry.registerView({
        id: "gated",
        title: "Gated",
        when: (ctx) => ctx.get("show") === true,
        mount(surface) {
          surface.textContent = "Present";
          return () => {
            throw new Error("cleanup");
          };
        },
      });
    const old = register();
    document.body.append(view);
    await settle(view);
    expect(view.shadowRoot!.textContent).toContain("not available");
    registry.setContext("show", true);
    await settle(view);
    const previous = view.shadowRoot!.querySelector(".surface")!;
    expect(previous.textContent).toBe("Present");
    old.dispose();
    register();
    await settle(view);
    expect(previous.isConnected).toBe(false);
    expect(view.shadowRoot!.textContent).toContain("Present");
    registry.setContext("show", false);
    await settle(view);
    expect(view.shadowRoot!.textContent).toContain("not available");
    view.remove();
  });
  test("mounts once across unrelated updates and remounts after reconnect", async () => {
    const registry = new WorkbenchRegistry();
    let mounts = 0;
    let disposals = 0;
    registry.registerView({
      id: "example.view",
      title: "Example",
      mount(container) {
        mounts += 1;
        container.append(document.createElement("example-surface"));
        return () => {
          disposals += 1;
        };
      },
    });

    const host = new CwWorkbenchView();
    host.registry = registry;
    host.viewId = "example.view";
    document.body.append(host);
    await host.updateComplete;
    await Promise.resolve();
    expect(mounts).toBe(1);
    expect(host.shadowRoot?.querySelector("example-surface")).not.toBeNull();

    registry.setContext("streaming", true);
    await host.updateComplete;
    expect(mounts).toBe(1);
    expect(disposals).toBe(0);

    host.remove();
    expect(disposals).toBe(1);

    document.body.append(host);
    await host.updateComplete;
    await Promise.resolve();
    expect(mounts).toBe(2);
    expect(host.shadowRoot?.querySelector("example-surface")).not.toBeNull();

    host.remove();
    expect(disposals).toBe(2);
  });
});
