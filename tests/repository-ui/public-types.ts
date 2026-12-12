// Compile-only consumer of emitted declarations, independent of root export wiring.
import { CwFileTabs } from "@jpahd/chatworks/file-tabs";
import { reorderFileTabs } from "@jpahd/chatworks/file-tab-drag-controller";
import {
  CwFilePicker,
  type FileSearchClient,
  type RepositoryScope,
} from "@jpahd/chatworks/file-picker";
import { CwRepositoryTree, type RepositoryTreeClient } from "@jpahd/chatworks/repository-tree";
import { CwSourcePreview, type SourcePreviewAction } from "@jpahd/chatworks/source-preview";
import {
  SourcePreviewController,
  type FileIdentity,
  type SourcePreviewClient,
} from "@jpahd/chatworks/source-preview-controller";

const scope: RepositoryScope = { repositoryId: "fixture", ref: "immutable-fixture" };
const search: FileSearchClient = {
  async search(request, query, options) {
    options.signal.throwIfAborted();
    return {
      ref: request.ref,
      paths: [query].slice(0, options.limit),
      truncated: false,
      incomplete: false,
    };
  },
};
const source: SourcePreviewClient = {
  async preview(file, options) {
    options.signal.throwIfAborted();
    return {
      ref: file.ref,
      path: file.path,
      content: "source".slice(0, options.maxBytes),
      binary: false,
      truncated: false,
    };
  },
};
const children: RepositoryTreeClient = {
  async children(request, _path, options) {
    options.signal.throwIfAborted();
    return { ref: request.ref, entries: [], truncated: false, incomplete: false };
  },
};
const file: FileIdentity = { ...scope, path: "fixture.txt" };
const controller = new SourcePreviewController(source);
const tabs = new CwFileTabs();
tabs.addEventListener("cw:file-tabs-change", (event) => {
  tabs.tabs = reorderFileTabs(event.detail.tabs, event.detail.id, null);
});
const picker = new CwFilePicker();
picker.client = search;
picker.scope = scope;
picker.addEventListener("cw:file-picker-close", ({ detail }) => {
  const closed: undefined = detail;
  void closed;
});
picker.addEventListener("cw:file-open", (event) => {
  void controller.open("reader", event.detail);
});
const tree = new CwRepositoryTree();
tree.client = children;
tree.scope = scope;
tree.showHeader = false;
const view = new CwSourcePreview();
view.controller = controller;
const actions: readonly SourcePreviewAction[] = ["close", "refresh", "copy"];
view.actions = actions;
view.closeLabel = "Return to changes";
view.addEventListener("cw:source-preview-close", ({ detail }) => {
  const closed: FileIdentity = detail;
  void closed;
});
void controller.open("fixture", file);
