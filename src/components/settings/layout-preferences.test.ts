import { afterEach, expect, test } from "bun:test";
import { CwLayoutPreferences, type LayoutChangeDetail } from "./layout-preferences.js";

afterEach(() => {
  document.body.replaceChildren();
  localStorage.removeItem("gc.settings.sidebar-width");
  document.documentElement.style.removeProperty("--sidebar-width");
});

test("editing a private copy leaves the input object, document and stored settings alone", async () => {
  const values = Object.freeze({ "sidebar-width": "300px" });
  localStorage.setItem("gc.settings.sidebar-width", "290px");
  document.documentElement.style.setProperty("--sidebar-width", "280px");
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
  expect(localStorage.getItem("gc.settings.sidebar-width")).toBe("290px");
  expect(document.documentElement.style.getPropertyValue("--sidebar-width")).toBe("280px");
});

test("display values and accessible units match the range limits", async () => {
  const editor = new CwLayoutPreferences();
  editor.values = { "sidebar-width": "500px", "content-max-width": "835px", "font-size": "14px" };
  document.body.append(editor);
  await editor.updateComplete;
  const inputs = [...editor.shadowRoot!.querySelectorAll("input")];
  expect(inputs.map((i) => i.getAttribute("aria-valuetext"))).toEqual(["450px", "840px", "84%"]);
  expect(inputs.map((i) => i.value)).toEqual(["450", "840", "84"]);
  editor.values = {};
  await editor.updateComplete;
  expect(inputs.map((i) => i.value)).toEqual(["260", "820", "84"]);
});
