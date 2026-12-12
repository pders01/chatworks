/**
 * Register `cw-connection-wizard` without loading the settings panel or a transport.
 *
 * @module connection-wizard
 */
import { LitElement, html, css, nothing } from "lit";
import { customElement, property, state } from "lit/decorators.js";
import { consume } from "@lit/context";
import { classMap } from "lit/directives/class-map.js";
import { live } from "lit/directives/live.js";
import {
  llmConfigHostContext,
  type CatalogModel,
  type CatalogProvider,
  type LLMProfile,
  type LlmConfigHost,
  type LocalEndpoint,
} from "../../host.js";
import { providerOptions, modelOptions, isLocalhostURL } from "../../lib/catalog.js";
import "../primitives/combobox.js";
import type { ComboboxOption } from "../primitives/combobox.js";
import { browserStyles } from "../../styles.js";

/** Only model discovery is needed to test an endpoint. */
export type ModelDiscovery = Pick<LlmConfigHost, "discoverModels">;

/** Proposed profile and activation intent. The profile may contain credentials. */
export interface ProfileSaveDetail {
  profile: LLMProfile;
  activate: boolean;
}

type Step = "provider" | "auth" | "model" | "save";

/**
 * Create or edit a provider profile. Discovery is optional. The caller
 * handles persistence and activation.
 *
 * Listen for `gc-profile-save` with `{ profile, activate }` or `gc-profile-cancel`.
 * The save event can carry an API key; keep it within a trusted host and out of logs.
 */
@customElement("cw-connection-wizard")
export class GcConnectionWizard extends LitElement {
  @consume({ context: llmConfigHostContext, subscribe: true })
  @state()
  private llmConfigHost?: LlmConfigHost;

  /**
   * Supply a discovery client directly, inherit the configuration host with
   * `undefined`, or set `null` to prevent all discovery, including loopback.
   * Replacing the client discards pending results and the entered API key.
   */
  @property({ attribute: false }) discovery?: ModelDiscovery | null;

  private get client() {
    return this.discovery === undefined ? this.llmConfigHost : this.discovery;
  }

  private activeClient?: ModelDiscovery | null;
  private activeProfile?: LLMProfile | null;
  private request = 0;

  /** Catalog providers for the combobox. */
  @property({ type: Array }) catalog: CatalogProvider[] = [];

  /** Local discovered endpoints. */
  @property({ type: Array }) localEndpoints: LocalEndpoint[] = [];

  /** Replace the object to start a fresh draft. Null starts a new profile. */
  @property({ type: Object }) profile: LLMProfile | null = null;

  @state() private step: Step = "provider";
  @state() private manual = false;

  // Form state
  @state() private name = "";
  @state() private backend = "openai";
  @state() private baseUrl = "";
  @state() private model = "";
  @state() private apiKey = "";
  @state() private temperature = "";
  @state() private maxTokens = "";
  @state() private systemPrompt = "";

  // Discovery state
  @state() private discovering = false;
  @state() private discoveredModels: string[] = [];
  @state() private discoverError = "";
  @state() private providerName = "";
  // Richer model metadata from the catalog, used in preference to the
  // bare discoveredModels when the user picks a catalog-known provider.
  // Carries pricing/context/source data so the model step can render
  // without a live /v1/models probe.
  @state() private catalogModels: CatalogModel[] = [];

  override willUpdate(changed: Map<string, unknown>) {
    const profileChanged = changed.has("profile");
    const clientChanged =
      changed.has("discovery") || (this.discovery === undefined && changed.has("llmConfigHost"));
    if (!profileChanged && !clientChanged) return;

    this.invalidateDiscovery();
    this.activeClient = this.client;
    this.activeProfile = this.profile;
    this.apiKey = "";
    this.discoveredModels = [];
    if (profileChanged) {
      this.step = "provider";
      this.manual = false;
      this.name = this.profile?.name ?? "";
      this.backend = this.profile?.backend ?? "openai";
      this.baseUrl = this.profile?.baseUrl ?? "";
      this.model = this.profile?.model ?? "";
      this.temperature = this.profile?.temperature ?? "";
      this.maxTokens = this.profile?.maxTokens ?? "";
      this.systemPrompt = this.profile?.systemPrompt ?? "";
    }
    const provider = this.catalog.find((c) => {
      const base = c.defaultBaseUrl?.replace(/\/+$/, "");
      return base && (this.baseUrl === base || this.baseUrl.startsWith(base + "/"));
    });
    this.catalogModels = provider?.models ?? [];
    this.providerName = provider?.name ?? "";
  }

  override updated(changed: Map<string, unknown>) {
    if (changed.has("profile") && this.profile && isLocalhostURL(this.baseUrl)) {
      void this.testConnection(true);
    }
  }

  override disconnectedCallback() {
    super.disconnectedCallback();
    this.llmConfigHost = undefined;
    this.invalidateDiscovery();
    this.apiKey = "";
  }

  private get currentScope() {
    return (
      this.isConnected && this.activeProfile === this.profile && this.activeClient === this.client
    );
  }

  private invalidateDiscovery() {
    this.request++;
    this.discovering = false;
    this.discoverError = "";
  }

  private changeEndpoint(baseUrl: string, backend = this.backend) {
    this.invalidateDiscovery();
    if (baseUrl !== this.baseUrl || backend !== this.backend) {
      this.apiKey = "";
      this.model = "";
      this.catalogModels = [];
      this.discoveredModels = [];
      this.providerName = "";
    }
    this.baseUrl = baseUrl;
    this.backend = backend;
  }

  private get savedKey() {
    return this.profile?.baseUrl === this.baseUrl && this.profile.backend === this.backend
      ? this.profile.apiKey
      : "";
  }

  private changeKey(event: Event) {
    this.invalidateDiscovery();
    this.apiKey = (event.target as HTMLInputElement).value;
    this.discoveredModels = [];
  }

  // ── Provider options ────────────────────────────────────────

  private get providerOptions(): ComboboxOption[] {
    const local: ComboboxOption[] = this.localEndpoints.map((ep) => ({
      value: `local:${ep.url}`,
      label: ep.name,
      description: `local · ${ep.models?.length ?? 0} models`,
    }));
    return [
      ...local,
      ...providerOptions(this.catalog),
      { value: "openai", label: "openai (custom)", description: "OpenAI-compatible endpoint" },
      { value: "anthropic", label: "anthropic (custom)", description: "Anthropic API" },
    ];
  }

  /**
   * True when the current page is served over plain HTTP to a non-loopback
   * host. In that case the API key would travel in clear-text between
   * the browser and the host server, and the user deserves a warning
   * before entering one.
   */
  private get uiIsPlaintext(): boolean {
    if (typeof window === "undefined") return false;
    if (window.location.protocol !== "http:") return false;
    return !isLocalhostURL(window.location.href);
  }

  private get modelOptions(): ComboboxOption[] {
    return this.catalogModels.length
      ? modelOptions(this.catalogModels, this.providerName)
      : modelOptions(this.discoveredModels, this.providerName || "discovered");
  }

  // ── Actions ─────────────────────────────────────────────────

  private selectProvider(opt: ComboboxOption) {
    if (!this.currentScope || this.manual || this.step !== "provider") return;
    this.invalidateDiscovery();
    this.catalogModels = [];
    this.discoveredModels = [];

    if (opt.value.startsWith("local:")) {
      const url = opt.value.slice(6);
      this.changeEndpoint(url, "openai");
      this.providerName = opt.label;
      const ep = this.localEndpoints.find((e) => e.url === url);
      if (ep?.models?.length) {
        this.discoveredModels = ep.models;
        this.step = "model";
        return;
      }
    } else {
      const prov = this.catalog.find((c) => c.id === opt.value);
      if (prov) {
        this.changeEndpoint(prov.defaultBaseUrl ?? "", prov.type);
        this.providerName = prov.name;
        this.model = prov.defaultModelId ?? "";
        // Catalog already carries the model list — no /v1/models probe
        // needed to populate the dropdown. The user can still advance
        // through auth to validate their key; the model step renders
        // from this immediately.
        if (prov.models?.length) {
          this.catalogModels = prov.models;
        }
      } else {
        this.changeEndpoint(this.baseUrl, opt.value);
        this.providerName = opt.label;
      }
    }
    // Local endpoints without auth → go straight to model discovery.
    this.step = "auth";
    if (isLocalhostURL(this.baseUrl)) void this.testConnection();
  }

  private async testConnection(seed = false) {
    const client = this.client;
    if (!client || !this.currentScope || this.manual || this.step !== (seed ? "provider" : "auth"))
      return;
    const request = ++this.request;
    const current = () => request === this.request && this.currentScope;
    const baseUrl = this.baseUrl;
    this.discovering = !seed;
    this.discoverError = "";
    this.discoveredModels = [];
    try {
      const result = await client.discoverModels({
        baseUrl,
        apiKey: isLocalhostURL(baseUrl) ? "" : this.apiKey,
      });
      if (!current()) return;
      if (result.error || !result.modelIds.length) {
        if (!seed) this.discoverError = result.error || "No models returned";
        return;
      }
      this.discoveredModels = result.modelIds;
      if (result.providerName) this.providerName = result.providerName;
      this.catalogModels = [];
      if (!seed) this.step = "model";
    } catch (error) {
      if (current() && !seed)
        this.discoverError = error instanceof Error ? error.message : "Connection failed";
    } finally {
      if (current()) this.discovering = false;
    }
  }

  private navigate(step: Step) {
    this.invalidateDiscovery();
    this.step = step;
  }

  private goToSave() {
    if (!this.name) {
      // Auto-generate name from provider + model.
      const modelShort = this.model.split("/").pop() ?? this.model;
      this.name = `${this.providerName || this.backend} — ${modelShort}`;
    }
    this.step = "save";
  }

  private save(andActivate: boolean) {
    if (!this.currentScope || (!this.manual && this.step !== "save")) return;
    this.dispatchEvent(
      new CustomEvent<ProfileSaveDetail>("gc-profile-save", {
        detail: {
          profile: {
            id: this.profile?.id ?? "",
            name: this.name,
            backend: this.backend,
            baseUrl: this.baseUrl,
            model: this.model,
            apiKey: this.apiKey || this.savedKey || "",
            temperature: this.temperature,
            maxTokens: this.maxTokens,
            systemPrompt: this.systemPrompt,
          },
          activate: andActivate,
        },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private cancel() {
    this.invalidateDiscovery();
    this.apiKey = "";
    this.dispatchEvent(new CustomEvent("gc-profile-cancel", { bubbles: true, composed: true }));
  }

  // ── Render ──────────────────────────────────────────────────

  override render() {
    if (this.manual) return this.renderManual();
    return html`
      <div class="wizard" part="wizard">
        <div class="wizard-header" part="wizard-header">
          <h4 class="wizard-title" part="wizard-title">
            ${this.profile ? "Edit Profile" : "New Connection"}
          </h4>
          <button
            class="mode-toggle"
            part="mode-toggle"
            @click=${() => {
              this.invalidateDiscovery();
              this.manual = true;
            }}
          >
            manual entry
          </button>
        </div>
        <div class="steps" part="steps">${this.renderStepIndicator()}</div>
        <div class="step-content" part="step-content">
          ${this.step === "provider" ? this.renderProviderStep() : nothing}
          ${this.step === "auth" ? this.renderAuthStep() : nothing}
          ${this.step === "model" ? this.renderModelStep() : nothing}
          ${this.step === "save" ? this.renderSaveStep() : nothing}
        </div>
        <div class="wizard-footer" part="wizard-footer">
          ${this.step !== "provider"
            ? html`<button class="btn" part="btn" @click=${() => this.goBack()}>back</button>`
            : nothing}
          <span class="spacer" part="spacer"></span>
          <button class="btn" part="btn" @click=${() => this.cancel()}>cancel</button>
        </div>
      </div>
    `;
  }

  private renderStepIndicator() {
    const steps: { id: Step; label: string }[] = [
      { id: "provider", label: "Provider" },
      { id: "auth", label: "Connect" },
      { id: "model", label: "Model" },
      { id: "save", label: "Save" },
    ];
    const order: Step[] = ["provider", "auth", "model", "save"];
    const current = order.indexOf(this.step);
    return html`
      ${steps.map(
        (s, i) => html`
          <button
            class=${classMap({ "step-dot": true, done: i <= current, active: this.step === s.id })}
            part="step-dot ${i <= current ? "done" : ""} ${this.step === s.id ? "active" : ""}"
            @click=${() => {
              if (i < current) this.navigate(s.id);
            }}
            ?disabled=${i > current}
          >
            ${s.label}
          </button>
          ${i < steps.length - 1
            ? html`<span
                class="step-line ${i < current ? "done" : ""}"
                part="step-line ${i < current ? "done" : ""}"
              ></span>`
            : nothing}
        `,
      )}
    `;
  }

  private renderProviderStep() {
    return html`
      <div class="step-body" part="step-body">
        <p class="step-desc" part="step-desc">Where do you want to connect?</p>
        ${this.localEndpoints.length > 0
          ? html`
              <div class="quick-connect" part="quick-connect">
                <span class="quick-label" part="quick-label">Local</span>
                ${this.localEndpoints.map(
                  (ep) => html`
                    <button
                      class="quick-btn"
                      part="quick-btn"
                      @click=${() =>
                        this.selectProvider({
                          value: `local:${ep.url}`,
                          label: ep.name,
                          description: "",
                        })}
                    >
                      ${ep.name}
                    </button>
                  `,
                )}
              </div>
            `
          : nothing}
        <label class="field" part="field">
          <span>Search providers</span>
          <cw-combobox
            .options=${this.providerOptions}
            .value=${""}
            label="Search providers"
            placeholder="Type to search or paste a base URL…"
            @gc-select=${(e: CustomEvent) => this.selectProvider(e.detail)}
          ></cw-combobox>
        </label>
        <label class="field" part="field">
          <span>Or paste a base URL directly</span>
          <input
            type="text"
            class="input"
            part="input"
            placeholder="https://api.example.com/v1"
            .value=${this.baseUrl}
            @input=${(e: Event) => {
              this.changeEndpoint((e.target as HTMLInputElement).value);
            }}
            @keydown=${(e: KeyboardEvent) => {
              if (e.key === "Enter" && !e.isComposing && e.keyCode !== 229 && this.baseUrl) {
                this.navigate("auth");
              }
            }}
          />
        </label>
        ${this.baseUrl
          ? html`<button
              class="btn primary"
              part="btn primary"
              @click=${() => this.navigate("auth")}
            >
              next
            </button>`
          : nothing}
      </div>
    `;
  }

  private renderAuthStep() {
    const isLocal = isLocalhostURL(this.baseUrl);
    return html`
      <div class="step-body" part="step-body">
        <p class="step-desc" part="step-desc">
          ${this.providerName ? `Connect to ${this.providerName}` : `Connect to ${this.baseUrl}`}
        </p>
        <div class="connection-info" part="connection-info">
          <span class="info-label" part="info-label">Endpoint:</span>
          <code>${this.baseUrl}</code>
        </div>
        ${!isLocal
          ? html`
              ${this.uiIsPlaintext
                ? html`<p class="warn" part="warn">
                    This page is served over plain HTTP. Your API key will be sent to the server in
                    the clear — use HTTPS or a localhost deployment before entering a real key.
                  </p>`
                : nothing}
              <label class="field" part="field">
                <span>API Key</span>
                <input
                  type="password"
                  class="input"
                  part="input"
                  autocomplete="off"
                  placeholder=${this.savedKey === "••••••••" ? "current key preserved" : "sk-..."}
                  .value=${live(this.apiKey)}
                  @input=${this.changeKey}
                />
              </label>
            `
          : nothing}
        <div class="auth-actions" part="auth-actions">
          ${this.client
            ? html`<button
                class="btn primary"
                part="btn primary"
                ?disabled=${this.discovering}
                @click=${() => this.testConnection()}
              >
                ${this.discovering ? "connecting…" : "test connection"}
              </button>`
            : this.catalogModels.length
              ? nothing
              : html`<button
                  class="btn primary"
                  part="btn primary"
                  @click=${() => this.navigate("model")}
                >
                  enter model ID
                </button>`}
          ${this.catalogModels.length > 0
            ? html`<button
                class="btn secondary"
                part="btn secondary"
                type="button"
                @click=${() => this.navigate("model")}
                title="Skip validation — pick from the ${this.catalogModels.length} catalog models"
              >
                use catalog models (${this.catalogModels.length})
              </button>`
            : nothing}
        </div>
        ${this.discoverError
          ? html`<p class="error" part="error">${this.discoverError}</p>`
          : nothing}
        ${this.discoveredModels.length > 0
          ? html`<p class="success" part="success">
              Connected · ${this.discoveredModels.length} models available
            </p>`
          : nothing}
      </div>
    `;
  }

  private renderModelStep() {
    return html`
      <div class="step-body" part="step-body">
        <p class="step-desc" part="step-desc">Choose a model</p>
        <label class="field" part="field">
          <span>Model</span>
          <cw-combobox
            .options=${this.modelOptions}
            .value=${this.model}
            label="Model"
            placeholder="Search models…"
            @gc-select=${(e: CustomEvent) => {
              this.model = e.detail.value;
            }}
            @gc-input=${(e: CustomEvent) => {
              this.model = e.detail;
            }}
          ></cw-combobox>
        </label>
        <details class="advanced" part="advanced">
          <summary>Advanced</summary>
          <label class="field" part="field">
            <span>Temperature</span>
            <input
              type="text"
              class="input"
              part="input"
              placeholder="0"
              .value=${this.temperature}
              @input=${(e: Event) => {
                this.temperature = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
          <label class="field" part="field">
            <span>Max Tokens</span>
            <input
              type="text"
              class="input"
              part="input"
              placeholder="0 (default)"
              .value=${this.maxTokens}
              @input=${(e: Event) => {
                this.maxTokens = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
        </details>
        ${this.model
          ? html`<button class="btn primary" part="btn primary" @click=${() => this.goToSave()}>
              next
            </button>`
          : nothing}
      </div>
    `;
  }

  private renderSaveStep() {
    return html`
      <div class="step-body" part="step-body">
        <p class="step-desc" part="step-desc">Save this configuration</p>
        <label class="field" part="field">
          <span>Profile name</span>
          <input
            type="text"
            class="input"
            part="input"
            .value=${this.name}
            @input=${(e: Event) => {
              this.name = (e.target as HTMLInputElement).value;
            }}
          />
        </label>
        <label class="field" part="field">
          <span>System prompt (optional)</span>
          <textarea
            class="input textarea"
            part="input textarea"
            rows="3"
            placeholder="Additional instructions appended to the base prompt…"
            .value=${this.systemPrompt}
            @input=${(e: Event) => {
              this.systemPrompt = (e.target as HTMLTextAreaElement).value;
            }}
          ></textarea>
          <span class="field-hint" part="field-hint"
            >e.g. "respond concisely", "use German", model-specific instructions</span
          >
        </label>
        <div class="save-actions" part="save-actions">
          <button class="btn primary" part="btn primary" @click=${() => this.save(true)}>
            save & activate
          </button>
          <button class="btn" part="btn" @click=${() => this.save(false)}>save</button>
        </div>
      </div>
    `;
  }

  private renderManual() {
    return html`
      <div class="wizard" part="wizard">
        <div class="wizard-header" part="wizard-header">
          <h4 class="wizard-title" part="wizard-title">
            ${this.profile ? "Edit Profile" : "Manual Entry"}
          </h4>
          <button class="mode-toggle" part="mode-toggle" @click=${() => (this.manual = false)}>
            guided setup
          </button>
        </div>
        <div class="step-body" part="step-body">
          <label class="field" part="field"
            ><span>Name</span>
            <input
              type="text"
              class="input"
              part="input"
              .value=${this.name}
              @input=${(e: Event) => {
                this.name = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
          <label class="field" part="field"
            ><span>Backend</span>
            <cw-combobox
              .options=${[
                { value: "openai", label: "openai" },
                { value: "anthropic", label: "anthropic" },
              ]}
              .value=${this.backend}
              label="Backend"
              @gc-select=${(e: CustomEvent) => {
                this.changeEndpoint(this.baseUrl, e.detail.value);
              }}
              @gc-input=${(e: CustomEvent) => {
                this.changeEndpoint(this.baseUrl, e.detail);
              }}
            ></cw-combobox>
          </label>
          <label class="field" part="field"
            ><span>Base URL</span>
            <input
              type="text"
              class="input"
              part="input"
              .value=${this.baseUrl}
              @input=${(e: Event) => {
                this.changeEndpoint((e.target as HTMLInputElement).value);
              }}
            />
          </label>
          <label class="field" part="field"
            ><span>Model</span>
            <input
              type="text"
              class="input"
              part="input"
              .value=${this.model}
              @input=${(e: Event) => {
                this.model = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
          <label class="field" part="field"
            ><span>API Key</span>
            <input
              type="password"
              class="input"
              part="input"
              autocomplete="off"
              placeholder=${this.savedKey === "••••••••" ? "current key preserved" : ""}
              .value=${live(this.apiKey)}
              @input=${this.changeKey}
            />
          </label>
          <label class="field" part="field"
            ><span>Temperature</span>
            <input
              type="text"
              class="input"
              part="input"
              placeholder="0"
              .value=${this.temperature}
              @input=${(e: Event) => {
                this.temperature = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
          <label class="field" part="field"
            ><span>Max Tokens</span>
            <input
              type="text"
              class="input"
              part="input"
              placeholder="0"
              .value=${this.maxTokens}
              @input=${(e: Event) => {
                this.maxTokens = (e.target as HTMLInputElement).value;
              }}
            />
          </label>
          <label class="field" part="field"
            ><span>System Prompt</span>
            <textarea
              class="input textarea"
              part="input textarea"
              rows="3"
              placeholder="Optional additional instructions…"
              .value=${this.systemPrompt}
              @input=${(e: Event) => {
                this.systemPrompt = (e.target as HTMLTextAreaElement).value;
              }}
            ></textarea>
          </label>
        </div>
        <div class="save-actions" part="save-actions">
          <button class="btn primary" part="btn primary" @click=${() => this.save(true)}>
            save & activate
          </button>
          <button class="btn" part="btn" @click=${() => this.save(false)}>save</button>
          <button class="btn" part="btn" @click=${() => this.cancel()}>cancel</button>
        </div>
      </div>
    `;
  }

  private goBack() {
    const order: Step[] = ["provider", "auth", "model", "save"];
    const i = order.indexOf(this.step);
    if (i > 0) this.navigate(order[i - 1]);
  }

  static override styles = css`
    ${browserStyles}
    :host {
      display: block;
      min-inline-size: 0;
      max-inline-size: 100%;
    }
    .wizard {
      container-type: inline-size;
      /* Preserve a usable preferred width in shrink-to-fit grid and flex slots. */
      contain-intrinsic-inline-size: 22rem;
      overflow-wrap: anywhere;
      padding: var(--space-4, 1rem);
    }
    .wizard-header {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
      align-items: center;
      justify-content: space-between;
      margin-bottom: var(--space-3, 0.75rem);
    }
    .wizard-title {
      margin: 0;
    }
    .mode-toggle {
      padding: 2px 8px;
      cursor: pointer;
    }

    /* Step indicator */
    .steps {
      display: flex;
      align-items: center;
      gap: 0;
      margin-bottom: var(--space-4, 1rem);
    }
    .step-dot {
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
      border-radius: 999px;
      cursor: pointer;
    }
    .step-dot.active {
      color: HighlightText;
      background: Highlight;
    }
    .step-dot:disabled {
      cursor: default;
    }
    .step-line {
      flex: 1;
      height: 1px;
      min-width: 12px;
      background: var(--cw-border-color);
    }
    .step-line.done {
      background: Highlight;
    }

    @container (inline-size < 22rem) {
      .steps {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 6rem), 1fr));
        gap: var(--space-2, 0.5rem);
      }
      .step-line {
        display: none;
      }
    }

    /* Step content */
    .step-body {
      display: flex;
      flex-direction: column;
      gap: var(--space-3, 0.75rem);
    }
    .step-desc {
      margin: 0;
      color: var(--cw-muted-color);
    }

    /* Fields */
    .field {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .input {
      width: 100%;
      box-sizing: border-box;
      padding: var(--space-1, 0.25rem) var(--space-2, 0.5rem);
    }
    .textarea {
      resize: vertical;
      min-height: 3em;
    }

    /* Quick connect */
    .quick-connect {
      display: flex;
      align-items: center;
      gap: var(--space-2, 0.5rem);
      flex-wrap: wrap;
    }
    .quick-btn {
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      cursor: pointer;
    }

    /* Connection info */
    .connection-info {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--space-2, 0.5rem);
    }
    code {
      padding: 1px 6px;
    }

    /* Feedback */
    .error {
      margin: 0;
    }
    .success {
      margin: 0;
    }
    .warn {
      margin: 0;
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
      border-radius: 0.375rem;
      color: MarkText;
      background: Mark;
    }

    /* Advanced */
    details.advanced {
      padding: var(--space-2, 0.5rem) var(--space-3, 0.75rem);
    }
    details.advanced summary {
      cursor: pointer;
    }
    details.advanced[open] summary {
      margin-bottom: var(--space-2, 0.5rem);
    }

    /* Buttons */
    .btn {
      padding: var(--space-1, 0.25rem) var(--space-3, 0.75rem);
      cursor: pointer;
    }
    .btn:disabled {
      cursor: default;
    }
    .auth-actions {
      display: flex;
      gap: var(--space-2, 0.5rem);
      flex-wrap: wrap;
    }

    /* Footer */
    .wizard-footer {
      display: flex;
      align-items: center;
      margin-top: var(--space-3, 0.75rem);
      padding-top: var(--space-3, 0.75rem);
    }
    .spacer {
      flex: 1;
    }

    .save-actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--space-2, 0.5rem);
      margin-top: var(--space-2, 0.5rem);
    }
  `;
}

declare global {
  interface HTMLElementTagNameMap {
    "cw-connection-wizard": GcConnectionWizard;
  }
  interface HTMLElementEventMap {
    "gc-profile-save": CustomEvent<ProfileSaveDetail>;
    "gc-profile-cancel": CustomEvent<null>;
  }
}
