import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { LitElement, css, html } from "lit";
import { property } from "lit/decorators.js";
import { GcComposer } from "@jpahd/chatworks/composer";
import { createStoryRepoHost } from "./support/story-host.js";
import { gardenCommands } from "./support/garden-commands.js";
import "./support/story-host.js";

void GcComposer;

type ComposerArgs = {
  placeholder: string;
  value: string;
  sending: boolean;
  compact: boolean;
  attachmentsDisabled: boolean;
  errorMsg: string;
  embeddedControls: boolean;
};

class StoryComposerFixture extends LitElement {
  @property() placeholder = "";
  @property() value = "";
  @property({ type: Boolean }) sending = false;
  @property({ type: Boolean }) compact = false;
  @property({ type: Boolean }) attachmentsDisabled = false;
  @property() errorMsg = "";
  @property({ type: Boolean }) embeddedControls = false;

  protected override updated(changed: Map<string, unknown>): void {
    if (!changed.has("value")) return;

    const composer = this.renderRoot.querySelector<GcComposer>("cw-composer");
    const value = this.value;
    composer?.setInput(value);
    if (!composer || !value) return;

    void composer.updateComplete.then(() => {
      if (this.value !== value) return;
      const textarea = composer.shadowRoot?.querySelector("textarea");
      if (!textarea) return;
      textarea.focus();
      textarea.setSelectionRange(value.length, value.length);
      textarea.dispatchEvent(
        new InputEvent("input", {
          bubbles: true,
          composed: true,
          inputType: "insertText",
        }),
      );
    });
  }

  override render() {
    return html`
      <cw-composer
        .slashCommands=${gardenCommands}
        repo-id="storybook"
        .placeholder=${this.placeholder}
        .sending=${this.sending}
        .compact=${this.compact}
        .attachmentsDisabled=${this.attachmentsDisabled}
        .errorMsg=${this.errorMsg}
      >
        ${this.embeddedControls
          ? html`<span slot="controls" style="display:flex; gap:.4rem; align-items:center">
              <span>2 queued</span>
              <button class="story-button" type="button">steer</button>
            </span>`
          : ""}
      </cw-composer>
    `;
  }

  static override styles = css`
    :host {
      display: block;
    }
    .story-button {
      font: inherit;
      min-block-size: 2.25rem;
    }
  `;
}

if (!customElements.get("cw-story-composer-fixture")) {
  customElements.define("cw-story-composer-fixture", StoryComposerFixture);
}

const meta = {
  title: "Chat/Composer",
  component: "cw-composer",
  parameters: {
    docs: {
      description: {
        component:
          "AI composer with auto-resizing input, attachments, file mentions, slash-command discovery, argument completion, and a slot for host-owned delivery controls.",
      },
    },
  },
  args: {
    placeholder: "Describe the workflow you want to build…",
    value: "",
    sending: false,
    compact: false,
    attachmentsDisabled: false,
    errorMsg: "",
    embeddedControls: false,
  },
  render: (args: ComposerArgs) => html`
    <cw-story-host .repoHost=${createStoryRepoHost()}>
      <div class="story-frame constrained centered">
        <section class="story-panel composer-stage">
          <div class="composer-stage-intro">
            <p class="story-label">composer dock</p>
            <h1>Shape the next assistant turn</h1>
            <p>
              Draft a request, attach workspace context, or discover commands without leaving the
              active workflow.
            </p>
          </div>
          <cw-story-composer-fixture
            .placeholder=${args.placeholder}
            .value=${args.value}
            .sending=${args.sending}
            .compact=${args.compact}
            .attachmentsDisabled=${args.attachmentsDisabled}
            .errorMsg=${args.errorMsg}
            .embeddedControls=${args.embeddedControls}
          ></cw-story-composer-fixture>
        </section>
      </div>
    </cw-story-host>
  `,
} satisfies Meta<ComposerArgs>;

export default meta;
type Story = StoryObj<ComposerArgs>;

export const Empty: Story = {};

export const SlashDiscovery: Story = {
  args: { value: "/" },
};

export const CommandsWithoutAttachments: Story = {
  args: { value: "/plan ", attachmentsDisabled: true },
};

export const FileMention: Story = {
  args: { value: "Review @src/" },
};

export const EmbeddedControls: Story = {
  args: {
    value: "Prioritize early planting tasks and include volunteer handovers.",
    embeddedControls: true,
    compact: true,
  },
};

export const Sending: Story = {
  args: {
    value: "Draft a seasonal planting plan",
    sending: true,
  },
};

export const Error: Story = {
  args: {
    value: "Draft a seasonal planting plan",
    errorMsg: "The assistant service is unavailable",
  },
};
