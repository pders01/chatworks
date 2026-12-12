/**
 * Search supplied choices or registered commands with `cw-command-palette`.
 * Call `show()` from your own shortcut or button.
 *
 * @module command-palette
 */
import { LitElement, css, html, nothing, type PropertyValues } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { repeat } from "lit/directives/repeat.js";
import type { WorkbenchRegistry } from "../../lib/workbench.js";
import { browserStyles } from "../../styles.js";
import { RegistryBinding } from "./registry-binding.js";

/** Searchable display fields. The palette never calls methods on supplied choices. */
export interface CommandChoice {
  id: string;
  title: string;
  category?: string;
  description?: string;
}

export interface CommandSelectedDetail {
  id: string;
}

/** A modal command chooser. Direct choices emit `cw:command-selected` and
 * close unless prevented. Only registry commands emit `cw:command-executed`
 * or `cw:command-error`. The host owns global shortcuts and authorization. */
@customElement("cw-command-palette")
export class CwCommandPalette extends LitElement {
  /** Unique IDs in display order. Replace the array to update it.
   * Any array (including empty) takes precedence over the registry. */
  @property({ attribute: false }) commands?: readonly CommandChoice[];
  @property({ attribute: false }) registry?: WorkbenchRegistry;
  @property({ type: String }) placeholder = "Type a command";

  private visible = false;
  private session = 0;
  @property({ type: Boolean, reflect: true })
  get open(): boolean {
    return this.visible;
  }
  set open(value: boolean) {
    if (value === this.visible) return;
    this.visible = value;
    ++this.session;
  }

  @state() private query = "";
  @state() private activeIndex = 0;
  @state() private running?: CommandChoice;
  @state() private error = "";

  private readonly binding = new RegistryBinding(
    this,
    () => (this.commands === undefined ? this.registry : undefined),
    (event) => {
      const { kind, id } = (event as CustomEvent).detail;
      if (kind === "commands" && this.running?.id === id) this.running = undefined;
      this.requestUpdate();
    },
  );
  private results: readonly CommandChoice[] = [];

  override disconnectedCallback(): void {
    this.running = undefined;
    this.renderRoot.querySelector("dialog")?.close();
    super.disconnectedCallback();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const reset =
      changed.has("open") ||
      changed.has("commands") ||
      (this.commands === undefined && changed.has("registry"));
    if (reset) {
      this.query = "";
      this.running = undefined;
      this.error = "";
      this.activeIndex = 0;
    }
    const previous = this.results[this.activeIndex];
    this.results = this.open ? this.matchingCommands() : [];
    if (!reset && !changed.has("query") && previous)
      this.activeIndex = this.results.indexOf(previous);
    if (!this.results.length) this.activeIndex = -1;
  }

  protected override updated(changed: PropertyValues): void {
    const dialog = this.renderRoot.querySelector("dialog")!;
    if (this.open && this.isConnected && !dialog.open) dialog.showModal();
    else if (!this.open && dialog.open) dialog.close();
    if (changed.has("activeIndex") || changed.has("query"))
      this.renderRoot
        .querySelector<HTMLElement>("[aria-selected='true']")
        ?.scrollIntoView({ block: "nearest" });
  }

  private matchingCommands(): readonly CommandChoice[] {
    const query = this.query.trim().toLocaleLowerCase();
    const commands = this.commands ?? this.registry?.commands() ?? [];
    if (!query) return commands;
    return commands.filter((command) =>
      [command.title, command.category, command.description, command.id].some((value) =>
        value?.toLocaleLowerCase().includes(query),
      ),
    );
  }

  /** Open the palette with a fresh query. Calling again while open does nothing. */
  show(): void {
    this.open = true;
  }

  /** Dismiss this session. A running registry command is not cancelled. */
  close(): void {
    if (!this.open) return;
    this.open = false;
    this.dispatchEvent(new CustomEvent("cw:palette-closed", { bubbles: true, composed: true }));
  }

  private input(event: Event): void {
    this.query = (event.target as HTMLInputElement).value;
    this.activeIndex = 0;
    this.error = "";
  }

  private async execute(
    command: CommandChoice,
    registry: WorkbenchRegistry | undefined,
    current: () => boolean,
  ): Promise<void> {
    if (this.running) return;
    const { id } = command;
    if (!registry) {
      const accepted = this.dispatchEvent(
        new CustomEvent<CommandSelectedDetail>("cw:command-selected", {
          detail: { id },
          bubbles: true,
          composed: true,
          cancelable: true,
        }),
      );
      if (accepted && current()) this.close();
      return;
    }
    this.running = command;
    this.error = "";
    try {
      await registry.executeCommand(id);
      if (!current() || this.running !== command) return;
      this.dispatchEvent(
        new CustomEvent("cw:command-executed", {
          detail: { id },
          bubbles: true,
          composed: true,
        }),
      );
      if (current()) this.close();
    } catch (error) {
      if (!current() || this.running !== command) return;
      this.error = error instanceof Error ? error.message : String(error);
      this.dispatchEvent(
        new CustomEvent("cw:command-error", {
          detail: { id, error },
          bubbles: true,
          composed: true,
        }),
      );
    } finally {
      if (current() && this.running === command) this.running = undefined;
    }
  }

  override render() {
    return html`<dialog aria-label="Command palette" @cancel=${this.close}>
      ${this.open ? this.renderCommands() : nothing}
    </dialog>`;
  }

  private renderCommands() {
    const { session, commands, query, results } = this;
    const registry = commands === undefined ? this.registry : undefined;
    const connection = this.binding.connection;
    const current = () =>
      this.isConnected &&
      this.open &&
      this.session === session &&
      this.binding.connection === connection &&
      this.commands === commands &&
      (commands !== undefined || registry === this.registry);
    const dismiss = (event: Event) => {
      if (current() && this.renderRoot.contains(event.currentTarget as Node)) this.close();
    };
    const valid = (event: Event) => {
      if (
        !current() ||
        this.query !== query ||
        !this.renderRoot.contains(event.currentTarget as Node)
      )
        return false;
      const available = this.matchingCommands();
      return (
        available.length === results.length && results.every((item, i) => item === available[i])
      );
    };
    const keydown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        (event.key === "Enter" && event.keyCode === 229) ||
        !valid(event)
      )
        return;
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        if (results.length)
          this.activeIndex = Math.max(
            0,
            Math.min(results.length - 1, this.activeIndex + (event.key === "ArrowDown" ? 1 : -1)),
          );
      } else if (event.key === "Enter") {
        event.preventDefault();
        const command = results[this.activeIndex];
        if (command) void this.execute(command, registry, current);
      }
    };
    const listId = "cw-command-palette-list";
    const active = results[this.activeIndex];
    return html`
      <div class="backdrop" part="backdrop" @click=${dismiss}></div>
      <section class="palette" part="palette">
        <div class="search">
          <input
            part="input"
            type="text"
            inputmode="search"
            autofocus
            autocomplete="off"
            spellcheck="false"
            .value=${this.query}
            placeholder=${this.placeholder}
            aria-label="Search commands"
            role="combobox"
            aria-autocomplete="list"
            aria-controls=${listId}
            aria-expanded="true"
            aria-activedescendant=${active ? `cw-command-${this.activeIndex}` : nothing}
            @input=${this.input}
            @keydown=${keydown}
          />
          <button type="button" class="close" part="close" @click=${dismiss}>Close</button>
        </div>
        <div id=${listId} class="commands" part="commands" role="listbox" aria-label="Commands">
          ${repeat(
            results,
            (command) => command,
            (command, index) => html`
              <button
                id=${`cw-command-${index}`}
                type="button"
                role="option"
                tabindex="-1"
                aria-selected=${index === this.activeIndex ? "true" : "false"}
                class=${index === this.activeIndex ? "active" : ""}
                part="command ${index === this.activeIndex ? "active" : ""}"
                ?disabled=${Boolean(this.running)}
                @mousedown=${(event: MouseEvent) => event.preventDefault()}
                @pointerenter=${(event: PointerEvent) => {
                  if (valid(event)) this.activeIndex = index;
                }}
                @click=${(event: Event) => {
                  if (valid(event)) void this.execute(command, registry, current);
                }}
              >
                <span class="copy" part="copy">
                  <strong>${command.title}</strong>
                  ${command.description ? html`<small>${command.description}</small>` : nothing}
                </span>
                ${command.category
                  ? html`<span class="category" part="category">${command.category}</span>`
                  : nothing}
              </button>
            `,
          )}
        </div>
        ${results.length
          ? nothing
          : html`<p class="empty" part="empty" role="status">No matching commands</p>`}
        ${this.error ? html`<p class="error" part="error" role="alert">${this.error}</p>` : nothing}
      </section>
    `;
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: contents;
    }
    dialog {
      inset: 0;
      margin: 0;
      padding: 0;
      border: none;
      inline-size: 100%;
      block-size: 100%;
      max-inline-size: none;
      max-block-size: none;
      background: transparent;
      color: inherit;
    }
    dialog:modal,
    dialog::backdrop {
      overscroll-behavior: contain;
    }
    dialog::backdrop {
      overflow: hidden;
      background: transparent;
    }
    .backdrop {
      position: absolute;
      inset: 0;
      background: color-mix(in srgb, CanvasText 36%, transparent);
    }
    .palette {
      position: relative;
      display: flex;
      flex-direction: column;
      width: min(620px, calc(100% - 2rem));
      max-height: min(80dvh, 520px);
      margin: max(8dvh, 1rem) auto 0;
      overflow: auto;
      overflow-wrap: anywhere;
      border: 1px solid var(--cw-border-color);
      border-radius: 0.75rem;
      background: Canvas;
      box-shadow: 0 1rem 3rem color-mix(in srgb, CanvasText 24%, transparent);
    }
    .search {
      display: flex;
      align-items: center;
      padding-inline-end: 0.5rem;
      border-block-end: 1px solid var(--cw-border-color);
    }
    input {
      min-width: 0;
      flex: 1;
      height: 3rem;
      padding: 0 1rem;
      border: 0;
      border-radius: 0;
      color: inherit;
      background: transparent;
    }
    input:focus-visible {
      outline-offset: -3px;
    }
    .commands {
      overflow: auto;
      padding: 0.35rem;
      min-block-size: 0;
    }
    button[role="option"] {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      box-sizing: border-box;
      width: 100%;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      border: 1px solid transparent;
      border-radius: 0.375rem;
      color: inherit;
      background: transparent;
      text-align: left;
      cursor: pointer;
    }
    button.active {
      color: HighlightText;
      background: Highlight;
    }
    .copy {
      display: grid;
      min-width: 0;
      gap: 0.2rem;
    }

    .category {
      flex: none;
      max-inline-size: 40%;
      color: var(--cw-muted-color);
      font-size: 0.8125rem;
    }
    button.active .category {
      color: inherit;
    }
    .empty,
    .error {
      margin: 0;
      padding: 1rem;
    }
    .empty {
      color: var(--cw-muted-color);
    }
  `;
}

declare global {
  interface HTMLElementEventMap {
    "cw:command-selected": CustomEvent<CommandSelectedDetail>;
    "cw:command-executed": CustomEvent<{ id: string }>;
    "cw:command-error": CustomEvent<{ id: string; error: unknown }>;
    "cw:palette-closed": CustomEvent<null>;
  }
  interface HTMLElementTagNameMap {
    "cw-command-palette": CwCommandPalette;
  }
}
