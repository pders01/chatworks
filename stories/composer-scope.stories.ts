import type { Meta, StoryObj } from "@storybook/web-components-vite";
import { expect, fn, waitFor } from "storybook/test";
import { html } from "lit";
import { transformSlashCommands } from "@jpahd/chatworks/slash";
import { GcComposer } from "@jpahd/chatworks/composer";
import { EntryType, type FilePreview, type RepoHost } from "@jpahd/chatworks/host";
import { CwStoryHost, createStoryRepoHost } from "./support/story-host.js";

void GcComposer;
void CwStoryHost;

const meta = {
  title: "Chat/Composer/Host scope",
  component: "cw-composer",
  render: () => html`
    <cw-story-host>
      <div class="story-frame constrained centered">
        <!-- Inline-size containers need a host-owned width in a centered grid. -->
        <cw-composer style="width: min(100%, 860px)" .repoId=${"draft:current"}></cw-composer>
      </div>
    </cw-story-host>
  `,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function tree(name: string) {
  return {
    entries: [{ name, type: EntryType.FILE, size: 10n, blobSha: "test" }],
    refResolved: "main",
  };
}

function preview(content: string): FilePreview {
  return { path: "shared.txt", content, size: 10n, binary: false, truncated: false };
}

function repo(content = "current contents") {
  return {
    ...createStoryRepoHost(),
    listTree: fn(async () => tree("shared.txt")),
    listBranches: fn(async () => ({ branches: [], tags: [] })),
    getFilePreview: fn(async () => preview(content)),
  };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

async function fixture(canvas: HTMLElement) {
  const host = canvas.querySelector<CwStoryHost>("cw-story-host")!;
  const composer = canvas.querySelector<GcComposer>("cw-composer")!;
  await host.updateComplete;
  await composer.updateComplete;
  const textarea = composer.shadowRoot!.querySelector("textarea")!;
  const root = composer.shadowRoot!;
  const setRepo = async (value: RepoHost) => {
    host.repoHost = value;
    await host.updateComplete;
    await composer.updateComplete;
  };
  const type = async (value: string) => {
    textarea.focus();
    textarea.value = value;
    textarea.setSelectionRange(value.length, value.length);
    textarea.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true }));
    await composer.updateComplete;
  };
  return { composer, textarea, root, setRepo, type };
}

export const ApplicationActions: Story = {
  play: async ({ canvasElement }) => {
    const { composer, root, type } = await fixture(canvasElement);
    const config = canvasElement.querySelector<CwStoryHost>("cw-story-host")!.llmConfigHost;
    config.discoverLocalEndpoints = fn(config.discoverLocalEndpoints);
    config.getProviderCatalog = fn(config.getProviderCatalog);
    config.getConfig = fn(config.getConfig);
    config.listProfiles = fn(config.listProfiles);
    const actions: unknown[] = [];
    const send = fn();
    composer.addEventListener("gc:send", send);
    composer.addEventListener("gc:slash-action", (event) => actions.push(event.detail));
    for (const command of ["/model garden", "/profile Local Garden"]) {
      await type(command);
      root.querySelector<HTMLButtonElement>(".send")!.click();
      await composer.updateComplete;
    }
    expect(actions).toEqual([
      { command: "model", args: ["garden"] },
      { command: "profile", args: ["Local Garden"] },
    ]);
    expect(send).not.toHaveBeenCalled();
    expect(config.discoverLocalEndpoints).not.toHaveBeenCalled();
    expect(config.getProviderCatalog).not.toHaveBeenCalled();
    expect(config.getConfig).not.toHaveBeenCalled();
    expect(config.listProfiles).not.toHaveBeenCalled();
  },
};

export const FileNamesOnly: Story = {
  play: async ({ canvasElement }) => {
    const { composer, textarea, root, type, setRepo } = await fixture(canvasElement);
    const inherited = repo();
    await setRepo(inherited);
    composer.attachmentsDisabled = true;
    composer.slashCommands = [];
    composer.repository = { listTree: async () => tree("notes.txt") };
    await composer.updateComplete;
    await type("@notes");
    await waitFor(() =>
      expect(root.querySelector(".mention-item")?.textContent).toContain("notes.txt"),
    );
    expect(root.querySelector(".mention-preview, dialog, input[type=file]")).toBeNull();
    expect(inherited.getFilePreview).not.toHaveBeenCalled();
    expect(inherited.listTree).not.toHaveBeenCalled();

    const stale = root.querySelector<HTMLElement>(".mention-item")!;
    composer.repository = null;
    stale.click();
    await composer.updateComplete;
    expect(textarea.value).toBe("@notes");
    expect(root.querySelector(".mention-picker")).toBeNull();
    await type("/diff main");
    const sent = fn();
    composer.addEventListener("gc:send", sent);
    textarea.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", cancelable: true }));
    expect(sent).toHaveBeenCalledOnce();
    expect(sent.mock.calls[0][0].detail).toEqual({ text: "/diff main", attachments: [] });
  },
};

export const AttachmentScope: Story = {
  play: async ({ canvasElement }) => {
    const { composer, root, textarea, type } = await fixture(canvasElement);
    await type("Keep this draft");
    const drop = (file: File) => {
      const data = new DataTransfer();
      data.items.add(file);
      root
        .querySelector("form")!
        .dispatchEvent(new DragEvent("drop", { dataTransfer: data, cancelable: true }));
    };
    const file = (name: string) => new File(["text"], name, { type: "text/plain" });
    drop(file("one.txt"));
    drop(file("two.txt"));
    await waitFor(() => expect(root.querySelectorAll("cw-attachment")).toHaveLength(2));
    const pending = deferred<ArrayBuffer>();
    const slow = file("pending.txt");
    const read = fn(() => pending.promise);
    slow.arrayBuffer = read;
    drop(slow);
    await waitFor(() => expect(read).toHaveBeenCalledOnce());
    composer.attachmentsDisabled = true;
    await composer.updateComplete;
    expect(root.querySelector("cw-attachment, input[type=file], .attach-btn")).toBeNull();
    const blocked = file("blocked.txt");
    const blockedRead = fn(async () => new ArrayBuffer(4));
    blocked.arrayBuffer = blockedRead;
    drop(blocked);
    const data = new DataTransfer();
    data.items.add(blocked);
    textarea.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, cancelable: true }));
    composer.attachmentsDisabled = false;
    await composer.updateComplete;
    pending.resolve(new ArrayBuffer(4));
    drop(file("current.txt"));
    await waitFor(() =>
      expect(root.querySelector("cw-attachment")?.attachment?.filename).toBe("current.txt"),
    );
    expect(blockedRead).not.toHaveBeenCalled();
    expect(root.querySelectorAll("cw-attachment")).toHaveLength(1);
    expect(textarea.value).toBe("Keep this draft");
  },
};

export const RestoreDraft: Story = {
  play: async ({ canvasElement }) => {
    const { root, composer, textarea, type } = await fixture(canvasElement);
    const sent = fn();
    composer.addEventListener("gc:send", sent);
    const pick = (picker: HTMLInputElement, file: File) => {
      const files = new DataTransfer();
      files.items.add(file);
      picker.files = files.files;
      picker.dispatchEvent(new Event("change", { bubbles: true }));
    };
    const picker = root.querySelector<HTMLInputElement>("input[type=file]")!;
    const file = () => new File(["notes"], "plant.txt", { type: "text/plain" });
    await type("  /diff main");
    pick(picker, file());
    await waitFor(() => expect(composer.draft.attachments).toHaveLength(1));
    const saved = composer.draft;
    const pending = deferred<ArrayBuffer>();
    const late = file();
    late.arrayBuffer = fn(() => pending.promise);
    pick(picker, late);
    await waitFor(() => expect(late.arrayBuffer).toHaveBeenCalled());
    composer.restoreDraft({ text: "Other session", attachments: [] });
    root.querySelector<HTMLButtonElement>(".send")!.click();
    pending.resolve(new ArrayBuffer(5));
    await composer.updateComplete;
    pick(picker, file());
    await type("New message");
    expect(sent).not.toHaveBeenCalled();
    expect(composer.draft.attachments).toHaveLength(0);
    composer.restoreDraft(saved);
    await composer.updateComplete;
    expect(textarea.value).toBe("  /diff main");
    expect(root.querySelectorAll("cw-attachment")).toHaveLength(1);
    expect(root.querySelector("[role=listbox]")).toBeNull();
    root.querySelector<HTMLButtonElement>(".send")!.click();
    expect(sent).toHaveBeenCalledOnce();
    expect(sent.mock.calls[0][0].detail.attachments[0].filename).toBe("plant.txt");
  },
};

export const QualifiedDiffRefs: Story = {
  play: async ({ canvasElement }) => {
    const { composer, textarea, root, setRepo, type } = await fixture(canvasElement);
    const ref = { name: "main", commit: "a".repeat(40), committerTime: 0n, subject: "" };
    const legacy = { ...ref, name: "old", fullRef: "" };
    await setRepo({
      ...repo(),
      listBranches: async () => ({
        branches: [{ ...ref, fullRef: "refs/heads/main" }, legacy, { ...ref, name: "topic/one" }],
        tags: [{ ...ref, fullRef: "refs/tags/main" }, legacy],
      }),
    });
    for (const [index, selector] of ["refs/heads/main", "refs/tags/main", "topic/one"].entries()) {
      await type(index === 2 ? "/diff topic" : "/diff main");
      const options = () => root.querySelectorAll<HTMLElement>("#arg-list [role=option]");
      await waitFor(() => expect(options()).toHaveLength(index === 2 ? 1 : 2));
      options()[index === 2 ? 0 : index].click();
      await composer.updateComplete;
      await expect(transformSlashCommands(textarea.value)).toBe(
        `[[diff from=${selector} to=HEAD]]`,
      );
    }
    await type("/diff ");
    await waitFor(() => expect(root.querySelector("#arg-list")).not.toBeNull());
    await expect(root.querySelector("#arg-list")!.textContent).not.toContain("old");
  },
};

export const DisabledDraftAndAllocation: Story = {
  play: async ({ canvasElement }) => {
    const { composer, textarea, root, setRepo, type } = await fixture(canvasElement);
    const host = repo();
    await setRepo(host);
    await expect(composer.fileMentionsDisabled).toBe(false);
    composer.fileMentionsDisabled = true;
    composer.repoId = "draft:general";
    await composer.updateComplete;
    for (const text of ["Review @", "/diff HEAD ", "/diff "]) await type(text);
    await expect(host.listTree).not.toHaveBeenCalled();
    await expect(host.listBranches).not.toHaveBeenCalled();
    await expect(host.getFilePreview).not.toHaveBeenCalled();
    await expect(root.querySelector(".mention-picker, .arg-list")).toBeNull();
    await type("/");
    await expect(root.querySelector(".slash-list")).not.toBeNull();

    const files = new DataTransfer();
    files.items.add(new File(["notes"], "notes.txt", { type: "text/plain" }));
    const picker = root.querySelector<HTMLInputElement>('input[type="file"]')!;
    picker.files = files.files;
    picker.dispatchEvent(new Event("change", { bubbles: true }));
    await waitFor(() => expect(root.querySelector("cw-attachment")).not.toBeNull());
    const attachment = root.querySelector("cw-attachment");
    await type("Review @shared");
    composer.repoId = "allocated-session";
    composer.fileMentionsDisabled = false;
    await composer.updateComplete;
    await expect(textarea.value).toBe("Review @shared");
    await expect(root.activeElement).toBe(textarea);
    await expect(textarea.selectionStart).toBe(textarea.value.length);
    await expect(root.querySelector("cw-attachment")).toBe(attachment);
    await expect(host.listTree).not.toHaveBeenCalled();
    await type(textarea.value);
    await waitFor(() =>
      expect(root.querySelector(".preview-code")?.textContent).toContain("current contents"),
    );
    await expect(host.listTree).toHaveBeenCalledWith({ repoId: "allocated-session", path: "" });
    await expect(host.getFilePreview).toHaveBeenCalledWith({
      repoId: "allocated-session",
      path: "shared.txt",
    });
  },
};

export const CachedScopeChanges: Story = {
  play: async ({ canvasElement }) => {
    const { composer, textarea, root, setRepo, type } = await fixture(canvasElement);
    let host = repo();
    await setRepo(host);
    for (const change of ["repoId", "repoHost", "disabled"] as const) {
      await type("/diff ");
      await waitFor(() => expect(root.querySelector(".arg-list")).not.toBeNull());
      await type("Review @shared");
      await waitFor(() => expect(root.querySelector(".preview-code")).not.toBeNull());
      if (change === "repoId") composer.repoId = "another-session";
      if (change === "repoHost") {
        host = repo("replacement host");
        await setRepo(host);
      }
      if (change === "disabled") composer.fileMentionsDisabled = true;
      await composer.updateComplete;
      await expect(root.querySelector(".mention-picker, .arg-list")).toBeNull();
      await expect(textarea.value).toBe("Review @shared");
      await expect(root.activeElement).toBe(textarea);
      if (change === "disabled") {
        composer.fileMentionsDisabled = false;
        await composer.updateComplete;
      }
      const treeCalls = host.listTree.mock.calls.length;
      const refCalls = host.listBranches.mock.calls.length;
      const previewCalls = host.getFilePreview.mock.calls.length;
      await type("/diff ");
      await waitFor(() => expect(host.listBranches).toHaveBeenCalledTimes(refCalls + 1));
      await type("Review @shared");
      await waitFor(() => expect(host.getFilePreview).toHaveBeenCalledTimes(previewCalls + 1));
      await expect(host.listTree).toHaveBeenCalledTimes(treeCalls + 1);
    }
  },
};

export const PendingCompletionScopeChanges: Story = {
  play: async ({ canvasElement }) => {
    const { composer, root, setRepo, type } = await fixture(canvasElement);
    for (const text of ["@", "/diff HEAD ", "/diff "]) {
      for (const fail of [false, true]) {
        const oldTree = deferred<Awaited<ReturnType<RepoHost["listTree"]>>>();
        const oldRefs = deferred<Awaited<ReturnType<RepoHost["listBranches"]>>>();
        const oldHost = {
          ...repo(),
          listTree: fn(() => oldTree.promise),
          listBranches: fn(() => oldRefs.promise),
        };
        await setRepo(oldHost);
        await type(text);
        await expect(
          text === "/diff " ? oldHost.listBranches : oldHost.listTree,
        ).toHaveBeenCalledTimes(1);
        composer.repoId += ":next";
        await composer.updateComplete;
        const currentHost = repo();
        await setRepo(currentHost);
        await type(text);
        await waitFor(() =>
          expect(root.querySelector(text === "@" ? ".mention-list" : ".arg-list")).not.toBeNull(),
        );
        if (fail) {
          if (text === "/diff ") oldRefs.reject(new Error("old scope failed"));
          else oldTree.reject(new Error("old scope failed"));
        } else {
          oldTree.resolve(tree("obsolete.txt"));
          oldRefs.resolve({
            branches: [{ name: "obsolete-ref", commit: "old", committerTime: 0n, subject: "old" }],
            tags: [],
          });
        }
        // Drain the old response and all chained completion continuations.
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
        await composer.updateComplete;
        await type(text);
        await expect(currentHost.listTree).toHaveBeenCalledTimes(text === "/diff " ? 0 : 1);
        await expect(currentHost.listBranches).toHaveBeenCalledTimes(text === "/diff " ? 1 : 0);
        await expect(root.textContent).not.toContain("obsolete.txt");
        await expect(root.textContent).not.toContain("obsolete-ref");
        if (text !== "/diff ") {
          await waitFor(() =>
            expect(
              root.querySelector(text === "@" ? ".mention-list" : ".arg-list")?.textContent,
            ).toContain("shared.txt"),
          );
        } else {
          // Keep the selected ref visible and inside its highlight surface.
          const list = root.querySelector(".arg-list")!.getBoundingClientRect();
          const item = root.querySelector(".arg-item.active")!.getBoundingClientRect();
          const label = root.querySelector(".arg-item.active .arg-label")!;
          await expect(label.textContent).toBe("HEAD");
          const bounds = label.getBoundingClientRect();
          await expect(bounds.width).toBeGreaterThan(0);
          await expect(bounds.left).toBeGreaterThanOrEqual(item.left);
          await expect(bounds.right).toBeLessThanOrEqual(item.right);
          await expect(item.left).toBeGreaterThanOrEqual(list.left);
          await expect(item.right).toBeLessThanOrEqual(list.right);
        }
      }
    }
  },
};

export const PendingPreviewScopeChanges: Story = {
  play: async ({ canvasElement }) => {
    const { composer, root, setRepo, type } = await fixture(canvasElement);
    for (const fail of [false, true]) {
      const oldPreview = deferred<FilePreview>();
      const oldHost = { ...repo(), getFilePreview: fn(() => oldPreview.promise) };
      await setRepo(oldHost);
      await type("@shared");
      await waitFor(() => expect(oldHost.getFilePreview).toHaveBeenCalledTimes(1));
      composer.fileMentionsDisabled = true;
      await composer.updateComplete;
      await expect(root.querySelector(".mention-picker")).toBeNull();
      if (fail) oldPreview.reject(new Error("obsolete preview error"));
      else oldPreview.resolve(preview("obsolete preview"));
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      await composer.updateComplete;
      await expect(root.querySelector(".mention-picker")).toBeNull();
      const currentHost = repo("allocated contents");
      await setRepo(currentHost);
      composer.repoId = "allocated-session";
      composer.fileMentionsDisabled = false;
      await composer.updateComplete;
      await type("@shared");
      await waitFor(() =>
        expect(root.querySelector(".preview-code")?.textContent).toContain("allocated contents"),
      );
      await expect(root.textContent).not.toContain("obsolete preview");
    }
  },
};
