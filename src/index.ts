/**
 * Register chat and workbench elements and import host contracts and helpers.
 * Import the Connect adapter and experimental repository entries separately.
 *
 * @module chatworks
 */

// ── Custom-element registrations ─────────────────────────────────
import "./components/primitives/toast.js";
import "./components/primitives/loading-indicator.js";
import "./components/chat/attachment.js";
import "./components/chat/chat-turn.js";
import "./components/chat/message-input.js";
import "./components/chat/thinking-disclosure.js";
import "./components/chat/tool-event.js";
import "./components/primitives/combobox.js";
import "./components/compositions/chat-view.js";
import "./components/repository/diff-view.js";
import "./components/settings/layout-preferences.js";
import "./components/workbench/workbench-view.js";
import "./components/workbench/workbench-switcher.js";
import "./components/workbench/command-palette.js";

// ── Event-map augmentations ──────────────────────────────────────
import "./lib/events.js";

// ── Host contracts ──────────────────────────────────────────────
export * from "./host.js";

// ── Runtime helpers ──────────────────────────────────────────────
export {
  DisposableStore,
  WorkbenchExtensionHost,
  WorkbenchRegistry,
  WorkbenchServiceCollection,
  WorkbenchStorage,
  asDisposable,
  customElementView,
  extensionFromModule,
  toDisposable,
  type Disposable,
  type DisposableLike,
  type WorkbenchCommand,
  type WorkbenchCommandContext,
  type WorkbenchContextValue,
  type WorkbenchContribution,
  type WorkbenchExtension,
  type WorkbenchExtensionContext,
  type WorkbenchExtensionModule,
  type WorkbenchPredicate,
  type WorkbenchView,
  type WorkbenchViewContext,
} from "./lib/workbench.js";
export { copyText } from "./lib/clipboard.js";
export {
  parseUnifiedDiff,
  extractDiffLineHtml,
  splitDiffHtml,
  highlightWordDiffs,
  addLineNumbers,
  type DiffLineKind,
  type ParsedDiff,
  type ParsedDiffFile,
  type ParsedDiffHunk,
  type ParsedDiffLine,
} from "./lib/diff.js";
export {
  layoutGraph,
  type GraphCommitInput,
  type GraphLayout,
  type GraphNode,
} from "./lib/commit-graph.js";
export { toast } from "./components/primitives/toast.js";

// ── Public types (event payloads) ────────────────────────────────
export type * from "./lib/events.js";
