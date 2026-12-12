import { css, html, nothing } from "lit";
import { live } from "lit/directives/live.js";

// Keep the textarea in its owner's shadow root. A nested element would break
// the composer's ID references to its status, listbox and active option.
interface FieldOptions {
  value: string;
  placeholder: string;
  label: string;
  disabled: boolean;
  describedBy: string;
  onInput(value: string): void;
  onShortcut?(event: KeyboardEvent): void;
  onPaste?(event: ClipboardEvent): void;
  autocomplete?: boolean;
  list?: string;
  active?: string;
}

export function messageField(field: FieldOptions) {
  return html`<textarea
    part="input"
    .value=${live(field.value)}
    ?disabled=${field.disabled}
    rows="1"
    placeholder=${field.placeholder}
    aria-label=${field.label}
    aria-describedby=${field.describedBy}
    aria-autocomplete=${field.autocomplete ? "list" : nothing}
    aria-controls=${field.list ?? nothing}
    aria-activedescendant=${field.active ?? nothing}
    @paste=${field.onPaste}
    @input=${(event: Event) => field.onInput((event.currentTarget as HTMLTextAreaElement).value)}
    @keydown=${(event: KeyboardEvent) => {
      if (event.defaultPrevented || field.disabled) return;
      const enter = event.key === "Enter";
      // WebKit can end composition before delivering the confirming Enter.
      if (event.isComposing || (enter && event.keyCode === 229)) return;
      if (enter && event.shiftKey) return;
      field.onShortcut?.(event);
      if (enter && !event.defaultPrevented) {
        event.preventDefault();
        (event.currentTarget as HTMLTextAreaElement).form?.requestSubmit();
      }
    }}
  ></textarea>`;
}

// Native field sizing also follows programmatic changes and wrapping.
export function syncMessageHeight(root: ParentNode) {
  if (CSS.supports("field-sizing", "content")) return;
  const area = root.querySelector("textarea");
  if (!area) return;
  area.style.height = "auto";
  if (area.value) area.style.height = Math.min(area.scrollHeight, window.innerHeight * 0.4) + "px";
}

export function sendButton(disabled: boolean) {
  return html`<button
    type="submit"
    aria-label="Send message"
    class="send"
    part="send"
    ?disabled=${disabled}
  >
    <svg
      width="16"
      height="16"
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d="M8 12V4M4 7l4-4 4 4" />
    </svg>
  </button>`;
}

export const messageFieldStyles = css`
  textarea {
    width: 100%;
    box-sizing: border-box;
    resize: none;
    padding: var(--space-1, 0.25rem);
    min-height: 2.5rem;
    max-height: 40vh;
    overflow-y: auto;
    border: 0;
    color: inherit;
    background: transparent;
    field-sizing: content;
  }
  .send {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 2.25rem;
    height: 2.25rem;
    padding: 0;
    border-color: Highlight;
    color: HighlightText;
    background: Highlight;
    cursor: pointer;
    flex-shrink: 0;
  }
  .send:disabled {
    border-color: var(--cw-border-color);
    color: var(--cw-muted-color);
    background: ButtonFace;
    cursor: not-allowed;
  }
`;
