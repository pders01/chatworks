/**
 * Use `cw-combobox` for suggestions that also allow free-form input.
 *
 * @module combobox
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { browserStyles } from "../../styles.js";

/**
 * A combobox option with a value and display label.
 * Optionally includes a secondary description line.
 */
export interface ComboboxOption {
  value: string;
  label: string;
  description?: string;
}

/**
 * `cw-combobox` offers suggestions while accepting free-form text.
 *
 * Follows the WAI-ARIA Combobox pattern:
 *   - role="combobox" on the input
 *   - role="listbox" on the dropdown
 *   - role="option" on each item
 *   - aria-activedescendant for keyboard focus
 *   - aria-expanded to signal dropdown state
 *
 * Features:
 *   - Filters options as the user types (case-insensitive substring)
 *   - Keyboard: ArrowDown/Up to navigate, Enter to select, Escape to close
 *   - Free-form input: typing a value not in the list is allowed
 *   - Fires "gc-select" CustomEvent when an option is picked
 *   - Fires "gc-input" CustomEvent on every keystroke
 *
 * @example
 * ```html
 * <cw-combobox
 *   .options=${[{ value: "openai", label: "OpenAI", description: "GPT models" }]}
 *   .value=${"openai"}
 *   label="Provider"
 *   placeholder="Select provider"
 *   @gc-select=${(e) => console.log(e.detail)}
 *   @gc-input=${(e) => console.log(e.detail)}
 * ></cw-combobox>
 * ```
 */
@customElement("cw-combobox")
export class GcCombobox extends LitElement {
  @property({ type: Array }) options: ComboboxOption[] = [];
  @property({ type: String }) value = "";
  @property({ type: String }) placeholder = "";
  /** Accessible name for the internal text input. */
  @property({ type: String }) label = "Options";
  @property({ type: String, attribute: "empty-hint" }) emptyHint = "";

  @state() private open = false;
  @state() private activeIndex = -1;
  @state() private filter = "";

  private _id = `gcb-${Math.random().toString(36).slice(2, 8)}`;

  private get filtered(): ComboboxOption[] {
    const q = this.filter.toLowerCase();
    if (!q) return this.options;
    return this.options.filter(
      (o) =>
        o.label.toLowerCase().includes(q) ||
        o.value.toLowerCase().includes(q) ||
        (o.description?.toLowerCase().includes(q) ?? false),
    );
  }

  private renderedOptions = this.options;
  private blurTimer?: ReturnType<typeof setTimeout>;
  private _scrollListener = () => this.positionListbox();

  private show() {
    clearTimeout(this.blurTimer);
    this.open = true;
    this.activeIndex = -1;
    // Track scroll on any ancestor to keep the dropdown aligned.
    window.addEventListener("scroll", this._scrollListener, { capture: true });
  }

  private hide() {
    this.open = false;
    this.activeIndex = -1;
    window.removeEventListener("scroll", this._scrollListener, {
      capture: true,
    } as EventListenerOptions);
  }

  private select(opt: ComboboxOption) {
    if (
      !this.isConnected ||
      !this.open ||
      this.options !== this.renderedOptions ||
      !this.filtered.includes(opt)
    )
      return;
    this.value = opt.value;
    this.filter = opt.label;
    this.hide();
    this.dispatchEvent(
      new CustomEvent("gc-select", { detail: opt, bubbles: true, composed: true }),
    );
    // Return focus to input after selection.
    const input = this.renderRoot.querySelector("input");
    input?.focus();
  }

  private onInput(e: Event) {
    const val = (e.target as HTMLInputElement).value;
    this.filter = val;
    this.value = val;
    this.show();
    this.dispatchEvent(new CustomEvent("gc-input", { detail: val, bubbles: true, composed: true }));
  }

  private onKeydown(e: KeyboardEvent) {
    const items = this.filtered;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!this.open) {
          this.show();
          this.activeIndex = 0;
        } else {
          this.activeIndex = Math.min(this.activeIndex + 1, items.length - 1);
        }
        this.scrollActiveIntoView();
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!this.open) {
          this.show();
          this.activeIndex = items.length - 1;
        } else {
          this.activeIndex = Math.max(this.activeIndex - 1, 0);
        }
        this.scrollActiveIntoView();
        break;
      case "Home":
        if (this.open) {
          e.preventDefault();
          this.activeIndex = 0;
          this.scrollActiveIntoView();
        }
        break;
      case "End":
        if (this.open) {
          e.preventDefault();
          this.activeIndex = items.length - 1;
          this.scrollActiveIntoView();
        }
        break;
      case "Enter":
        e.preventDefault();
        if (this.open && this.activeIndex >= 0 && this.activeIndex < items.length) {
          this.select(items[this.activeIndex]);
        } else {
          this.hide();
        }
        break;
      case "Escape":
        if (this.open) {
          e.preventDefault();
          e.stopPropagation();
          this.hide();
        }
        break;
      case "Tab":
        this.hide();
        break;
    }
  }

  /** Scroll the active option into view within the listbox. */
  private scrollActiveIntoView() {
    this.updateComplete.then(() => {
      const opt = this.renderRoot.querySelector(".option.active") as HTMLElement | null;
      opt?.scrollIntoView({ block: "nearest" });
    });
  }

  private onFocus() {
    this.filter = this.displayValue();
    this.show();
  }

  /** Position the listbox using fixed coordinates to escape overflow
   * clipping. Opens downward by default; flips above when the viewport
   * has more room above the input than below (typical when the input
   * sits near the bottom of a modal or page).
   *
   * The listbox's natural height is capped at 240px by CSS, so we
   * compare "space below" against the min of (desired, natural) — no
   * point flipping if the dropdown already fits comfortably below. */
  private positionListbox() {
    const input = this.renderRoot.querySelector("input");
    const listbox = this.renderRoot.querySelector(".listbox") as HTMLElement | null;
    if (!input || !listbox) return;
    const rect = input.getBoundingClientRect();
    const gap = 2;
    const naturalHeight = listbox.scrollHeight;
    const desired = Math.min(naturalHeight, 240);
    const below = window.innerHeight - rect.bottom - gap;
    const above = rect.top - gap;
    // Prefer downward unless below clips the dropdown AND above has more room.
    const flipUp = below < desired && above > below;
    if (flipUp) {
      const maxH = Math.min(desired, above);
      listbox.style.top = "auto";
      listbox.style.bottom = `${window.innerHeight - rect.top + gap}px`;
      listbox.style.maxHeight = `${maxH}px`;
    } else {
      const maxH = Math.min(desired, below);
      listbox.style.bottom = "auto";
      listbox.style.top = `${rect.bottom + gap}px`;
      listbox.style.maxHeight = `${maxH}px`;
    }
    listbox.style.left = `${rect.left}px`;
    listbox.style.width = `${rect.width}px`;
  }

  private onBlur() {
    // Delay to allow click events on the listbox to fire first.
    this.blurTimer = setTimeout(() => this.hide(), 150);
  }

  /** Resolve the display label for the current value. */
  private displayValue(): string {
    const match = this.options.find((o) => o.value === this.value);
    return match ? match.label : this.value;
  }

  override willUpdate(changed: Map<string, unknown>) {
    if (changed.has("options")) {
      this.renderedOptions = this.options;
      this.activeIndex = -1;
    }
    // Preserve a typed query, but reflect host resets even while focused.
    if (
      (changed.has("value") && (!this.open || this.filter !== this.value)) ||
      (changed.has("options") && !this.open)
    ) {
      this.filter = this.displayValue();
      this.activeIndex = -1;
    }
  }

  override updated() {
    // Position the listbox after Lit has rendered it into the DOM.
    if (this.open) {
      this.positionListbox();
    }
  }

  override connectedCallback() {
    super.connectedCallback();
    this.filter = this.displayValue();
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    clearTimeout(this.blurTimer);
    this.hide();
  }

  override render() {
    const items = this.filtered;
    const listId = `${this._id}-list`;
    const showEmpty = this.open && items.length === 0 && Boolean(this.emptyHint);
    return html`
      <div class="combobox-wrap" part="combobox-wrap">
        <input
          part="input"
          role="combobox"
          aria-label=${this.label}
          aria-autocomplete="list"
          aria-expanded=${this.open && (items.length > 0 || showEmpty) ? "true" : "false"}
          aria-controls=${listId}
          aria-activedescendant=${this.activeIndex >= 0
            ? `${this._id}-opt-${this.activeIndex}`
            : ""}
          autocomplete="off"
          .value=${this.filter}
          placeholder=${this.placeholder}
          @input=${this.onInput}
          @keydown=${this.onKeydown}
          @focus=${this.onFocus}
          @blur=${this.onBlur}
        />
        ${showEmpty
          ? html`<div
              id=${listId}
              class="listbox empty-hint"
              part="listbox empty-hint"
              role="status"
            >
              ${this.emptyHint}
            </div>`
          : nothing}
        ${this.open && items.length > 0
          ? html`
              <ul
                id=${listId}
                role="listbox"
                class="listbox"
                part="listbox"
                aria-label="Suggestions"
              >
                ${items.map(
                  (opt, i) => html`
                    <li
                      id="${this._id}-opt-${i}"
                      role="option"
                      class="option ${i === this.activeIndex ? "active" : ""}"
                      part="option ${i === this.activeIndex ? "active" : ""}"
                      aria-selected=${i === this.activeIndex ? "true" : "false"}
                      @mousedown=${(e: Event) => {
                        e.preventDefault(); // prevent blur
                        this.select(opt);
                      }}
                      @mouseenter=${() => {
                        this.activeIndex = i;
                      }}
                    >
                      <span class="option-label" part="option-label">${opt.label}</span>
                      ${opt.description
                        ? html`<span class="option-desc" part="option-desc"
                            >${opt.description}</span
                          >`
                        : nothing}
                    </li>
                  `,
                )}
              </ul>
            `
          : nothing}
      </div>
    `;
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: block;
      position: relative;
    }
    .combobox-wrap {
      position: relative;
    }
    input {
      width: 100%;
      box-sizing: border-box;
      padding: var(--space-1, 4px) var(--space-2, 8px);
    }
    input:focus-visible {
      outline: 2px solid currentColor;
      outline-offset: 1px;
    }
    .listbox {
      position: fixed;
      z-index: 9999;
      margin: 0;
      padding: var(--space-1, 4px);
      max-height: 240px;
      overflow-y: auto;
      border: 1px solid var(--cw-border-color);
      border-radius: 0.5rem;
      background: Canvas;
      box-shadow: 0 0.5rem 1.5rem color-mix(in srgb, CanvasText 16%, transparent);
      list-style: none;
    }
    .empty-hint {
      padding: var(--space-2, 8px);
      color: var(--cw-muted-color);
    }
    .option {
      display: flex;
      flex-direction: column;
      gap: var(--space-1, 4px);
      padding: var(--space-2, 8px) var(--space-3, 12px);
      cursor: pointer;
      border-radius: 0.375rem;
    }
    .option.active {
      color: HighlightText;
      background: Highlight;
    }
    .option-label {
      font-weight: 600;
    }
    .option-desc {
      color: var(--cw-muted-color);
      font-size: 0.875rem;
    }
    .option.active .option-desc {
      color: inherit;
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-combobox": GcCombobox;
  }
}
