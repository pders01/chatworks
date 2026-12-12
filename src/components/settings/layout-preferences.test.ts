import { afterEach, expect, test } from "bun:test";
import { CwLayoutPreferences, type LayoutChangeDetail } from "./layout-preferences.js";
import { GcSettingsPanel } from "../compositions/settings-panel.js";
import * as settings from "../../lib/settings.js";

afterEach(() => {
  document.body.replaceChildren();
  for (const key of settings.allKeys()) settings.reset(key);
});

test("editing a private copy leaves the input object, document and stored settings alone", async () => {
  const values = Object.freeze({ "sidebar-width": "300px" });
  settings.set("sidebar-width", "290px");
  const editor = new CwLayoutPreferences();
  const changes: LayoutChangeDetail[] = [];
  const host = document.createElement("section");
  host.attachShadow({ mode: "open" }).append(editor);
  host.addEventListener("cw:layout-change", (e) => changes.push(e.detail));
  editor.values = values;
  document.body.append(host);
  await editor.updateComplete;
  const slider = editor.shadowRoot!.querySelector("input")!;
  expect(slider.value).toBe("300");
  slider.value = "320";
  slider.dispatchEvent(new Event("input"));
  await editor.updateComplete;
  expect(changes).toEqual([{ key: "sidebar-width", value: "320px" }]);
  expect(editor.values["sidebar-width"]).toBe("320px");
  expect(values["sidebar-width"]).toBe("300px");
  expect(settings.get("sidebar-width")).toBe("290px");
  expect(document.documentElement.style.getPropertyValue("--sidebar-width")).toBe("290px");
});

test("display values and accessible units match the range limits", async () => {
  const editor = new CwLayoutPreferences();
  editor.values = { "sidebar-width": "500px", "content-max-width": "835px", "font-size": "14px" };
  document.body.append(editor);
  await editor.updateComplete;
  const inputs = [...editor.shadowRoot!.querySelectorAll("input")];
  expect(inputs.map((i) => i.getAttribute("aria-valuetext"))).toEqual(["450px", "840px", "84%"]);
  expect(inputs.map((i) => i.value)).toEqual(["450", "840", "84"]);
});

test("the assembled panel still applies layout changes using the original keys", async () => {
  const panel = new GcSettingsPanel();
  panel.open = true;
  document.body.append(panel);
  await panel.updateComplete;
  const control = panel.shadowRoot!.querySelector<HTMLInputElement>("#font-size")!;
  control.value = "105";
  control.dispatchEvent(new Event("input"));
  expect(settings.get("font-size")).toBe("1.05rem");
  expect(document.documentElement.style.getPropertyValue("--text-base")).toBe("1.05rem");
});
