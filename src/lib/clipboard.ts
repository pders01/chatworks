import { toast } from "./notify.js";

/**
 * Copy text in response to a user action and report success or failure through a `gc:toast` event.
 *
 * @module clipboard
 */
/**
 * Write to the browser clipboard. Failure emits an error event rather than rejecting.
 * Handle `gc:toast` yourself or import the toast entry and mount `cw-toast`.
 * @param el - Element from which to dispatch feedback.
 * @param text - Text to copy. The success toast includes a preview.
 * @param label - Prefix for the success toast.
 */
export async function copyText(el: HTMLElement, text: string, label = "Copied") {
  try {
    await navigator.clipboard.writeText(text);
    toast(el, `${label}: ${text.length > 40 ? text.slice(0, 37) + "…" : text}`, "success");
  } catch {
    toast(el, "Copy failed", "error");
  }
}
