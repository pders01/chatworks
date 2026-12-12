/**
 * Register `cw-message-input`, a multiline message field and send button without
 * commands, attachments, model discovery or repository access.
 *
 * @module message-input
 */
import { LitElement, css, html, type PropertyValues } from "lit";
import { customElement, property } from "lit/decorators.js";
import { browserStyles } from "../../styles.js";
import {
  messageField,
  messageFieldStyles,
  sendButton,
  syncMessageHeight,
} from "./message-field.js";

/** A snapshot of the draft at submission, including intentional whitespace. */
export interface MessageSubmitDetail {
  text: string;
}

/**
 * Listen for native `input` to read the current `value`, and `cw:message-submit`
 * to receive a nonblank draft. Enter and the send button request submission;
 * Shift+Enter adds a line. The application decides when to clear the draft.
 *
 * Put caller-owned buttons or status in the `controls` slot. They remain
 * application-owned, including their disabled state.
 */
@customElement("cw-message-input")
export class CwMessageInput extends LitElement {
  /** Assign a new string to prefill the field, or an empty string to clear it. */
  @property({ attribute: false }) value = "";
  /** Accessible name of the multiline textbox. */
  @property() label = "Message";
  @property() placeholder = "Write a message";
  /** Disable editing and submission without discarding the draft. */
  @property({ type: Boolean, reflect: true }) disabled = false;

  /** Focus the native textbox after the element has rendered. */
  override focus(options?: FocusOptions) {
    this.renderRoot?.querySelector("textarea")?.focus(options);
  }

  protected override updated(changes: PropertyValues) {
    if (changes.has("value")) syncMessageHeight(this.renderRoot);
  }

  private submit(event: SubmitEvent) {
    event.preventDefault();
    if (this.disabled || !this.value.trim()) return;
    this.dispatchEvent(
      new CustomEvent<MessageSubmitDetail>("cw:message-submit", {
        bubbles: true,
        composed: true,
        detail: { text: this.value },
      }),
    );
  }

  override render() {
    return html`<form part="form" @submit=${this.submit}>
      <slot name="controls"></slot>
      ${messageField({
        value: this.value,
        label: this.label || "Message",
        placeholder: this.placeholder,
        disabled: this.disabled,
        describedBy: "hint",
        onInput: (value) => {
          this.value = value;
        },
      })}
      <div>
        <span id="hint" part="hint">Enter to send · Shift+Enter for a new line</span>
        ${sendButton(this.disabled || !this.value.trim())}
      </div>
    </form>`;
  }

  static override styles = css`
    ${browserStyles}
    ${messageFieldStyles}
    :host {
      display: block;
      min-inline-size: 0;
    }
    form {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: var(--space-2, 0.5rem);
      padding: var(--space-3, 0.75rem);
      border: 1px solid var(--cw-border-color);
      border-radius: 0.75rem;
      background: Canvas;
    }
    div {
      display: flex;
      gap: var(--space-2, 0.5rem);
      justify-content: space-between;
      align-items: center;
    }
    span {
      color: var(--cw-muted-color);
      font-size: 0.875rem;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-message-input": CwMessageInput;
  }
  interface HTMLElementEventMap {
    "cw:message-submit": CustomEvent<MessageSubmitDetail>;
  }
}
