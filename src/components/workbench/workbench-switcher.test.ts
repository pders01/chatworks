import { afterEach, expect, test } from "bun:test";
import { WorkbenchRegistry } from "../../lib/workbench.js";
import { CwWorkbenchSwitcher } from "./workbench-switcher.js";

afterEach(() => document.body.replaceChildren());

test("direct navigation is controlled even with a registry and ignores stale choices", async () => {
  const el = new CwWorkbenchSwitcher();
  const registry = (el.registry = new WorkbenchRegistry());
  registry.registerView({ id: "one", title: "Registered", mount() {} });
  el.views = [{ id: "one", title: "Direct" }];
  const events: string[] = [];
  el.addEventListener("cw:view-selected", (e) => events.push(e.detail.id));
  document.body.append(el);
  await el.updateComplete;
  const old = el.shadowRoot!.querySelector("button")!;
  old.click();
  expect(el.selected).toBe("");
  expect(registry.activeView()).toBe("");
  el.views = [{ id: "one", title: "Replacement" }];
  old.click();
  await el.updateComplete;
  old.click();
  el.views = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector("nav")).toBeNull();
  el.views = undefined;
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).toContain("Registered");
  expect(events).toEqual(["one"]);
});

test("replaced registrations, redirects and detached buttons cannot announce stale navigation", async () => {
  const el = new CwWorkbenchSwitcher();
  const registry = (el.registry = new WorkbenchRegistry());
  const view = { id: "one", title: "One", mount() {} };
  const handle = registry.registerView(view);
  const events: string[] = [];
  el.addEventListener("cw:view-selected", (e) => events.push(e.detail.id));
  document.body.append(el);
  await el.updateComplete;
  const button = () => el.shadowRoot!.querySelector("button")!;
  const old = button();
  handle.dispose();
  registry.registerView(view);
  old.click();
  expect(registry.activeView()).toBe("");
  await el.updateComplete;
  registry.addEventListener("cw:workbench-change", () => registry.closeView(), { once: true });
  button().click();
  expect(events).toEqual([]);
  el.remove();
  button().click();
  registry.openView("one");
  document.body.append(el);
  await el.updateComplete;
  expect(button().getAttribute("aria-current")).toBe("page");
  expect(events).toEqual([]);
});
