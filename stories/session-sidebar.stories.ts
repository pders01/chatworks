import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { html } from "lit";
import { expect, userEvent } from "storybook/test";
import { GcSessionSidebar } from "@jpahd/chatworks/session-sidebar";
import { createStoryChatHost, storySessions } from "./support/story-host.js";
import "./support/story-host.js";

void GcSessionSidebar;

type SidebarArgs = {
  selected: string;
  empty: boolean;
};

const meta = {
  title: "Chat/Session sidebar",
  component: "cw-session-sidebar",
  args: {
    selected: "session-design",
    empty: false,
  },
  render: (args: SidebarArgs) => html`
    <cw-story-host .chatHost=${createStoryChatHost()}>
      <div class="story-frame constrained centered">
        <div
          class="story-panel"
          style="width:min(300px,100%); height:min(560px, calc(100vh - 2rem)); display:flex"
        >
          <cw-session-sidebar
            .sessions=${args.empty ? [] : storySessions}
            .selected=${args.selected}
            .repoId=${"storybook"}
            style="display:flex; flex:1; flex-direction:column; min-height:0"
          ></cw-session-sidebar>
        </div>
      </div>
    </cw-story-host>
  `,
} satisfies Meta<SidebarArgs>;

export default meta;
type Story = StoryObj<SidebarArgs>;

export const Populated: Story = {};

export const NavigationOnly: Story = {
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="width:min(320px,100%)">
      <cw-session-sidebar
        .sessions=${storySessions}
        .actions=${[]}
        selected="session-design"
        @gc:select-session=${(event: CustomEvent<{ sessionId: string }>) => {
          (event.currentTarget as GcSessionSidebar).selected = event.detail.sessionId;
        }}
      ></cw-session-sidebar>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const sidebar = canvasElement.querySelector("cw-session-sidebar")!;
    await sidebar.updateComplete;
    const root = sidebar.shadowRoot!;
    expect(root.querySelectorAll("button").length).toBe(storySessions.length);
    const filter = root.querySelector("input")!;
    await userEvent.type(filter, "not in the list");
    expect(root.textContent).toContain("No matching sessions");
    await userEvent.keyboard("{Control>}a{/Control}{Backspace}");
    await userEvent.click(root.querySelectorAll("button")[1]);
    expect(sidebar.selected).toBe(storySessions[1].id);
  },
};

export const ThreadLabels: Story = {
  render: () => html`<main class="story-frame constrained centered">
    <div class="story-panel" style="width:min(280px,100%)">
      <cw-session-sidebar
        .sessions=${storySessions}
        .actions=${[]}
        .labels=${{
          heading: "Threads",
          filter: "Filter threads",
          noMatches: "No matching threads",
          empty: "No threads yet",
        }}
        @gc:select-session=${(event: CustomEvent<{ sessionId: string }>) => {
          (event.currentTarget as GcSessionSidebar).selected = event.detail.sessionId;
        }}
      ></cw-session-sidebar>
    </div>
  </main>`,
  play: async ({ canvasElement }) => {
    const sidebar = canvasElement.querySelector("cw-session-sidebar")!;
    await sidebar.updateComplete;
    const root = sidebar.shadowRoot!;
    expect(root.querySelector("ul")).toHaveAccessibleName("Threads");
    const filter = root.querySelector("input")!;
    expect(filter).toHaveAccessibleName("Filter threads");
    await userEvent.type(filter, "not in the list");
    expect(root.textContent).toContain("No matching threads");
    sidebar.selected = storySessions[1].id;
    sidebar.clearFilter();
    await sidebar.updateComplete;
    expect(filter.value).toBe("");
    expect(root.activeElement).toBe(filter);
    expect(root.querySelector('[aria-current="true"]')?.textContent).toContain(
      storySessions[1].title,
    );
  },
};

export const RenameOnly: Story = {
  render: () => html`<cw-story-host .chatHost=${createStoryChatHost()}>
    <div class="story-frame constrained centered">
      <div class="story-panel" style="width:min(320px,100%)">
        <cw-session-sidebar
          .sessions=${storySessions}
          .actions=${["rename", "pin"]}
          .mutations=${{ async renameSession() {} }}
        ></cw-session-sidebar>
      </div>
    </div>
  </cw-story-host>`,
  play: async ({ canvasElement }) => {
    const sidebar = canvasElement.querySelector("cw-session-sidebar")!;
    await sidebar.updateComplete;
    const root = sidebar.shadowRoot!;
    expect(root.querySelector(".sess-pin")).toBeNull();
    root.querySelector("button")!.focus();
    await userEvent.keyboard("{F2}");
    const editor = root.querySelector<HTMLInputElement>(".rename-input")!;
    expect(root.activeElement).toBe(editor);
    editor.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", keyCode: 229 }));
    expect(root.activeElement).toBe(editor);
  },
};

export const Empty: Story = {
  args: { empty: true, selected: "" },
};
