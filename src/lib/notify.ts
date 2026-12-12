import type { ToastDetail } from "./events.js";

/** Request feedback from the host without registering or mounting a renderer. */
export function toast(el: HTMLElement, message: string, kind: ToastDetail["kind"] = "info") {
  el.dispatchEvent(
    new CustomEvent<ToastDetail>("gc:toast", {
      bubbles: true,
      composed: true,
      detail: { message, kind },
    }),
  );
}
