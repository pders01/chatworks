import type { ReactiveController, ReactiveControllerHost } from "lit";
import type { WorkbenchRegistry } from "../../lib/workbench.js";

/** Only observe the registry actually used by the connected view. */
export class RegistryBinding implements ReactiveController {
  private subscribed?: WorkbenchRegistry;
  private connected = false;
  connection = 0;

  constructor(
    private readonly host: ReactiveControllerHost,
    private readonly source: () => WorkbenchRegistry | undefined,
    private readonly change: (event: Event) => void = () => host.requestUpdate(),
  ) {
    host.addController(this);
  }

  hostConnected(): void {
    this.connected = true;
    ++this.connection;
    this.host.requestUpdate();
  }

  hostUpdate(): void {
    this.bind(this.connected ? this.source() : undefined);
  }

  hostDisconnected(): void {
    this.connected = false;
    this.bind(undefined);
  }

  private bind(next?: WorkbenchRegistry): void {
    if (this.subscribed === next) return;
    this.subscribed?.removeEventListener("cw:workbench-change", this.change);
    this.subscribed = next;
    next?.addEventListener("cw:workbench-change", this.change);
  }
}
