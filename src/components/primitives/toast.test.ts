import { expect, test } from "bun:test";
import { GcToast, toast } from "./toast.js";

test("the renderer follows its root and stops listening when removed", async () => {
  const panel = new GcToast();
  const first = document.createElement("section");
  const second = document.createElement("section");
  document.body.append(first, second);
  try {
    const original = first.attachShadow({ mode: "open" });
    const next = second.attachShadow({ mode: "open" });
    const button = document.createElement("button");
    original.append(button, panel);
    toast(button, "First", "success");
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("First");
    next.append(panel);
    toast(button, "Stale");
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelector('[role="alert"]')).toBeNull();
    next.append(button);
    toast(button, "Current");
    await panel.updateComplete;
    expect(panel.shadowRoot!.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(panel.shadowRoot!.querySelector('[role="alert"]')?.textContent).toContain("Current");
  } finally {
    first.remove();
    second.remove();
  }
});
