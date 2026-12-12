import { afterEach, expect, test } from "bun:test";
import { CwMessageInput } from "./message-input.js";
import { GcComposer } from "./composer.js";

afterEach(() => document.body.replaceChildren());

test("a message is a request, not an instruction to erase the draft", async () => {
  const field = new CwMessageInput();
  const wrapper = document.createElement("section");
  document.body.append(wrapper);
  wrapper.attachShadow({ mode: "open" }).append(field);
  const sent: string[] = [];
  wrapper.addEventListener("cw:message-submit", (event) => sent.push(event.detail.text));
  field.value = "  /diff main\n@file  ";
  await field.updateComplete;
  const root = field.shadowRoot!;
  const area = root.querySelector("textarea")!;
  expect(area.value).toBe(field.value);
  expect(area.hasAttribute("aria-autocomplete")).toBe(false);
  expect(root.querySelector("input, dialog, [role=listbox]")).toBeNull();
  root.querySelector("button")!.click();
  expect(sent).toEqual(["  /diff main\n@file  "]);
  expect(field.value).toBe(sent[0]);
  field.disabled = true;
  root.querySelector("form")!.requestSubmit();
  await field.updateComplete;
  expect(area.disabled).toBe(true);
  expect(sent).toHaveLength(1);
  field.disabled = false;
  field.value = "  \n ";
  await field.updateComplete;
  root.querySelector("form")!.requestSubmit();
  expect(sent).toHaveLength(1);
  expect(root.querySelector("button")!.disabled).toBe(true);
});

test("IME confirmation neither submits nor accepts a composer completion", async () => {
  for (const element of [new CwMessageInput(), new GcComposer()]) {
    const sent: Event[] = [];
    element.addEventListener("gc:send", (event) => sent.push(event));
    element.addEventListener("cw:message-submit", (event) => sent.push(event));
    document.body.append(element);
    await element.updateComplete;
    const area = element.shadowRoot!.querySelector("textarea")!;
    area.value = "/";
    area.dispatchEvent(new InputEvent("input", { bubbles: true }));
    await element.updateComplete;
    for (const ime of [{ isComposing: true }, { keyCode: 229 }]) {
      const event = new KeyboardEvent("keydown", { key: "Enter", cancelable: true, ...ime });
      expect(area.dispatchEvent(event)).toBe(true);
    }
    await element.updateComplete;
    expect(sent).toHaveLength(0);
    expect(area.value).toBe("/");
  }
});
