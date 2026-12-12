/**
 * Register commands, views and services without choosing an application layout. Use a separate registry for each independent workbench.
 *
 * @module workbench
 */
import { asDisposable, toDisposable, type Disposable, type DisposableLike } from "./disposable.js";
export { asDisposable, toDisposable, type Disposable, type DisposableLike } from "./disposable.js";
export type MaybePromise<T> = T | Promise<T>;
export type WorkbenchContextValue = string | number | boolean | null | undefined;
export type WorkbenchPredicate = (context: ReadonlyMap<string, WorkbenchContextValue>) => boolean;

export interface WorkbenchViewContext {
  readonly extensionId: string;
  readonly registry: WorkbenchRegistry;
  readonly services: WorkbenchServiceCollection;
}

/** A named view. Return cleanup from `mount` to release resources when the view changes. */
export interface WorkbenchView {
  id: string;
  title: string;
  region?: string;
  description?: string;
  icon?: string;
  order?: number;
  when?: WorkbenchPredicate;
  mount(container: HTMLElement, context: WorkbenchViewContext): MaybePromise<DisposableLike>;
}

export interface WorkbenchCommandContext extends WorkbenchViewContext {
  readonly commandId: string;
}

/** A named action. Its visibility predicate is not a permission check. */
export interface WorkbenchCommand {
  id: string;
  title: string;
  category?: string;
  description?: string;
  order?: number;
  when?: WorkbenchPredicate;
  run(context: WorkbenchCommandContext, ...args: unknown[]): MaybePromise<unknown>;
}

export interface WorkbenchContribution<T = unknown> {
  id: string;
  value: T;
  order?: number;
  when?: WorkbenchPredicate;
}

export interface WorkbenchExtension {
  id: string;
  name?: string;
  version?: string;
  activate(context: WorkbenchExtensionContext): MaybePromise<DisposableLike>;
  deactivate?(): MaybePromise<void>;
}

export interface WorkbenchExtensionContext extends WorkbenchViewContext {
  readonly extension: Readonly<Pick<WorkbenchExtension, "id" | "name" | "version">>;
  /** Append owned resources while active. Released in reverse order on deactivation. */
  readonly subscriptions: Disposable[];
  readonly storage: WorkbenchStorage;
  registerView(view: WorkbenchView): Disposable;
  registerCommand(command: WorkbenchCommand): Disposable;
  contribute<T>(point: string, contribution: WorkbenchContribution<T>): Disposable;
  executeCommand(id: string, ...args: unknown[]): Promise<unknown>;
  openView(id: string): void;
}

export interface WorkbenchExtensionModule {
  default?: WorkbenchExtension;
  extension?: WorkbenchExtension;
  id?: string;
  name?: string;
  version?: string;
  activate?(context: WorkbenchExtensionContext): MaybePromise<DisposableLike>;
  deactivate?(): MaybePromise<void>;
}

interface Owned<T> {
  owner: string;
  value: T;
}

export class DisposableStore implements Disposable {
  private readonly values = new Set<Disposable>();
  private disposed = false;

  add<T extends Disposable>(value: T): T {
    if (this.disposed) value.dispose();
    else this.values.add(value);
    return value;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const value of [...this.values].reverse()) {
      try {
        value.dispose();
      } catch {
        // Disposal is best-effort so one extension cannot leak the rest.
      }
    }
    this.values.clear();
  }
}

export class WorkbenchServiceCollection {
  private readonly values = new Map<string, unknown>();

  provide<T>(id: string, value: T): Disposable {
    requireId(id, "service");
    if (this.values.has(id)) throw new Error(`Workbench service already registered: ${id}`);
    this.values.set(id, value);
    return toDisposable(() => {
      if (this.values.get(id) === value) this.values.delete(id);
    });
  }

  get<T>(id: string): T {
    if (!this.values.has(id)) throw new Error(`Workbench service is not available: ${id}`);
    return this.values.get(id) as T;
  }

  tryGet<T>(id: string): T | undefined {
    return this.values.get(id) as T | undefined;
  }

  has(id: string): boolean {
    return this.values.has(id);
  }
}

export class WorkbenchStorage {
  private readonly memory = new Map<string, string>();

  constructor(
    private readonly namespace: string,
    private readonly backend?: Storage,
  ) {}

  get<T>(key: string, fallback: T): T {
    const raw = this.read(key);
    if (raw === null) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  set(key: string, value: unknown): void {
    const serialized = JSON.stringify(value);
    if (serialized === undefined)
      throw new Error("Workbench storage values must be JSON serializable");
    const namespaced = this.key(key);
    this.memory.set(namespaced, serialized);
    try {
      this.backend?.setItem(namespaced, serialized);
    } catch {
      // Keep the in-memory value when persistent storage is unavailable.
    }
  }

  delete(key: string): void {
    const namespaced = this.key(key);
    this.memory.delete(namespaced);
    try {
      this.backend?.removeItem(namespaced);
    } catch {
      // Storage may be blocked by the embedding host.
    }
  }

  private read(key: string): string | null {
    const namespaced = this.key(key);
    if (this.memory.has(namespaced)) return this.memory.get(namespaced) ?? null;
    try {
      return this.backend?.getItem(namespaced) ?? null;
    } catch {
      return null;
    }
  }

  private key(key: string): string {
    if (!key.trim()) throw new Error("Workbench storage keys cannot be empty");
    return `chatworks.workbench.${this.namespace}.${key}`;
  }
}

/** Tracks visible contributions, context keys and the active view per region. */
export class WorkbenchRegistry extends EventTarget {
  readonly services = new WorkbenchServiceCollection();

  private readonly viewEntries = new Map<string, Owned<WorkbenchView>>();
  private readonly commandEntries = new Map<string, Owned<WorkbenchCommand>>();
  private readonly contributionEntries = new Map<
    string,
    Map<string, Owned<WorkbenchContribution>>
  >();
  private readonly context = new Map<string, WorkbenchContextValue>();
  private readonly activeViews = new Map<string, string>();

  registerView(view: WorkbenchView, owner = "host"): Disposable {
    validateView(view);
    return this.register(this.viewEntries, view.id, { owner, value: { ...view } }, "view");
  }

  registerCommand(command: WorkbenchCommand, owner = "host"): Disposable {
    validateCommand(command);
    return this.register(
      this.commandEntries,
      command.id,
      { owner, value: { ...command } },
      "command",
    );
  }

  contribute<T>(point: string, contribution: WorkbenchContribution<T>, owner = "host"): Disposable {
    requireId(point, "contribution point");
    requireId(contribution.id, "contribution");
    let entries = this.contributionEntries.get(point);
    if (!entries) {
      entries = new Map();
      this.contributionEntries.set(point, entries);
    }
    if (entries.has(contribution.id)) {
      throw new Error(`Workbench contribution already registered: ${point}/${contribution.id}`);
    }
    const owned: Owned<WorkbenchContribution> = { owner, value: { ...contribution } };
    entries.set(contribution.id, owned);
    this.changed("contributions", contribution.id, point);
    return toDisposable(() => {
      if (entries?.get(contribution.id) !== owned) return;
      entries.delete(contribution.id);
      if (entries.size === 0) this.contributionEntries.delete(point);
      this.changed("contributions", contribution.id, point);
    });
  }

  views(region?: string): WorkbenchView[] {
    return [...this.viewEntries.values()]
      .map((entry) => entry.value)
      .filter(
        (view) =>
          (region === undefined || (view.region ?? "primary") === region) && this.visible(view),
      )
      .sort(compareContribution);
  }

  view(id: string): WorkbenchView | undefined {
    const value = this.viewEntries.get(id)?.value;
    return value && this.visible(value) ? value : undefined;
  }

  commands(): WorkbenchCommand[] {
    return [...this.commandEntries.values()]
      .map((entry) => entry.value)
      .filter((command) => this.visible(command))
      .sort(compareContribution);
  }

  command(id: string): WorkbenchCommand | undefined {
    const value = this.commandEntries.get(id)?.value;
    return value && this.visible(value) ? value : undefined;
  }

  contributions<T>(point: string): WorkbenchContribution<T>[] {
    return [...(this.contributionEntries.get(point)?.values() ?? [])]
      .map((entry) => entry.value as WorkbenchContribution<T>)
      .filter((contribution) => this.visible(contribution))
      .sort(compareContribution);
  }

  async executeCommand(id: string, ...args: unknown[]): Promise<unknown> {
    const entry = this.commandEntries.get(id);
    if (!entry || !this.visible(entry.value))
      throw new Error(`Workbench command is not available: ${id}`);
    return await entry.value.run(
      {
        commandId: id,
        extensionId: entry.owner,
        registry: this,
        services: this.services,
      },
      ...args,
    );
  }

  openView(id: string): void {
    const view = this.view(id);
    if (!view) throw new Error(`Workbench view is not available: ${id}`);
    const region = view.region ?? "primary";
    if (this.activeViews.get(region) === id) return;
    this.activeViews.set(region, id);
    this.changed("active-view", id, region);
  }

  closeView(region = "primary"): void {
    if (!this.activeViews.delete(region)) return;
    this.changed("active-view", "", region);
  }

  activeView(region = "primary"): string {
    const id = this.activeViews.get(region) ?? "";
    if (id && !this.view(id)) {
      this.activeViews.delete(region);
      return "";
    }
    return id;
  }

  setContext(key: string, value: WorkbenchContextValue): void {
    requireId(key, "context key");
    if (Object.is(this.context.get(key), value) && this.context.has(key)) return;
    if (value === undefined) this.context.delete(key);
    else this.context.set(key, value);
    for (const [region, id] of this.activeViews) {
      if (!this.view(id)) this.activeViews.delete(region);
    }
    this.changed("context", key);
  }

  getContext(key: string): WorkbenchContextValue {
    return this.context.get(key);
  }

  contextSnapshot(): ReadonlyMap<string, WorkbenchContextValue> {
    return new Map(this.context);
  }

  viewContext(id: string): WorkbenchViewContext {
    const entry = this.viewEntries.get(id);
    if (!entry) throw new Error(`Workbench view is not registered: ${id}`);
    return { extensionId: entry.owner, registry: this, services: this.services };
  }

  private visible(value: { when?: WorkbenchPredicate }): boolean {
    try {
      return value.when?.(this.contextSnapshot()) ?? true;
    } catch {
      return false;
    }
  }

  private register<T>(
    entries: Map<string, T>,
    id: string,
    value: T,
    kind: "view" | "command",
  ): Disposable {
    if (entries.has(id)) throw new Error(`Workbench ${kind} already registered: ${id}`);
    entries.set(id, value);
    this.changed(`${kind}s`, id);
    return toDisposable(() => {
      if (entries.get(id) !== value) return;
      entries.delete(id);
      if (kind === "view") {
        for (const [region, active] of this.activeViews) {
          if (active === id) this.activeViews.delete(region);
        }
      }
      this.changed(`${kind}s`, id);
    });
  }

  private changed(kind: string, id: string, point?: string): void {
    this.dispatchEvent(
      new CustomEvent("cw:workbench-change", {
        detail: { kind, id, ...(point ? { point } : {}) },
      }),
    );
  }
}

/** Owns extension lifetimes for one registry. Only activate trusted extension code. */
export class WorkbenchExtensionHost {
  private readonly active = new Map<string, { extension: WorkbenchExtension; dispose(): void }>();

  /**
   * @param registry - Shared commands, views and host services.
   * @param storageBackend - Omit for browser localStorage when available.
   * Pass null to keep extension storage in memory for each activation,
   * without even looking up browser storage. This is not a sandbox.
   */
  constructor(
    readonly registry: WorkbenchRegistry,
    private readonly storageBackend: Storage | null | undefined = defaultStorage(),
  ) {}

  ids(): string[] {
    return [...this.active.keys()];
  }

  /**
   * Activate once per ID. A failed activation disposes tracked registrations and releases the ID.
   * @throws If the ID is invalid or active, or activation fails.
   */
  async activate(extension: WorkbenchExtension): Promise<void> {
    const { id } = extension;
    requireId(id, "extension");
    if (this.active.has(id)) throw new Error(`Workbench extension already active: ${id}`);

    const subscriptions: Disposable[] = [];
    const activation = {
      extension,
      dispose() {
        // Drain before invoking cleanup: a disposer can reenter the host.
        const resources = new DisposableStore();
        for (const resource of subscriptions.splice(0)) resources.add(resource);
        resources.dispose();
      },
    };
    const current = () => this.active.get(id) === activation;
    const requireActive = () => {
      if (!current()) throw new Error(`Workbench extension is no longer active: ${id}`);
    };
    const register = (create: () => Disposable) => {
      requireActive();
      const resource = create();
      // Registration itself notifies listeners before returning the handle.
      if (current()) subscriptions.push(resource);
      else resource.dispose();
      return resource;
    };
    const context: WorkbenchExtensionContext = {
      extensionId: id,
      extension: Object.freeze({
        id,
        ...(extension.name ? { name: extension.name } : {}),
        ...(extension.version ? { version: extension.version } : {}),
      }),
      registry: this.registry,
      services: this.registry.services,
      subscriptions,
      storage: new WorkbenchStorage(id, this.storageBackend ?? undefined),
      registerView: (view) => register(() => this.registry.registerView(view, id)),
      registerCommand: (command) => register(() => this.registry.registerCommand(command, id)),
      contribute: (point, contribution) =>
        register(() => this.registry.contribute(point, contribution, id)),
      executeCommand: async (command, ...args) => {
        requireActive();
        return this.registry.executeCommand(command, ...args);
      },
      openView: (view) => {
        requireActive();
        this.registry.openView(view);
      },
    };

    this.active.set(id, activation);
    try {
      const result = asDisposable(await extension.activate(context));
      // Preserve the activation result's position relative to later subscriptions.
      if (result) subscriptions.push(result);
    } catch (error) {
      if (current()) this.active.delete(id);
      throw error;
    } finally {
      // Deactivation may already have drained earlier registrations.
      if (!current()) activation.dispose();
    }
  }

  /** Dispose registrations, then await the extension's cleanup hook. Unknown IDs are ignored. */
  async deactivate(id: string): Promise<void> {
    const active = this.active.get(id);
    if (!active) return;
    this.active.delete(id);
    active.dispose();
    await active.extension.deactivate?.();
  }

  /** Deactivate the initial set in reverse order, never a later replacement with the same ID. */
  async deactivateAll(): Promise<void> {
    for (const [id, activation] of [...this.active].reverse()) {
      if (this.active.get(id) === activation) await this.deactivate(id);
    }
  }
}

export function extensionFromModule(
  module: WorkbenchExtensionModule,
  fallback: { id: string; name?: string },
): WorkbenchExtension {
  const candidate = module.default ?? module.extension;
  if (candidate) return candidate;
  if (typeof module.activate !== "function") {
    throw new Error(`Extension module ${fallback.id} does not export activate()`);
  }
  return {
    id: module.id || fallback.id,
    name: module.name || fallback.name,
    version: module.version,
    activate: module.activate,
    deactivate: module.deactivate,
  };
}

export function customElementView(
  definition: Omit<WorkbenchView, "mount"> & {
    tagName: `${string}-${string}`;
    configure?: (element: HTMLElement, context: WorkbenchViewContext) => void;
  },
): WorkbenchView {
  const { tagName, configure, ...view } = definition;
  return {
    ...view,
    mount(container, context) {
      const element = document.createElement(tagName);
      configure?.(element, context);
      container.replaceChildren(element);
      return () => element.remove();
    },
  };
}

function compareContribution(
  left: { order?: number; title?: string; id: string },
  right: { order?: number; title?: string; id: string },
): number {
  return (
    (left.order ?? 0) - (right.order ?? 0) ||
    (left.title ?? left.id).localeCompare(right.title ?? right.id)
  );
}

function requireId(id: string, kind: string): void {
  if (!id?.trim() || /\s/.test(id))
    throw new Error(`Workbench ${kind} id must be non-empty and contain no whitespace`);
}

function validateView(view: WorkbenchView): void {
  requireId(view.id, "view");
  if (!view.title?.trim()) throw new Error(`Workbench view ${view.id} needs a title`);
  if (typeof view.mount !== "function") throw new Error(`Workbench view ${view.id} needs mount()`);
}

function validateCommand(command: WorkbenchCommand): void {
  requireId(command.id, "command");
  if (!command.title?.trim()) throw new Error(`Workbench command ${command.id} needs a title`);
  if (typeof command.run !== "function")
    throw new Error(`Workbench command ${command.id} needs run()`);
}

function defaultStorage(): Storage | undefined {
  try {
    return globalThis.localStorage;
  } catch {
    return undefined;
  }
}
