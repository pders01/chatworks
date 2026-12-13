/**
 * Format caller-supplied providers, models and source attribution for display.
 *
 * @module catalog
 */

/** Join source names in display order, or return an empty string when absent. */
export function formatSources(sources: readonly string[] | undefined): string {
  if (!sources || sources.length === 0) return "";
  return sources.join("+");
}

/** Collect model sources once each, in first-seen order. */
export function providerSources(c: ProviderChoice): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const m of c.models ?? []) {
    if (typeof m === "string") continue;
    for (const s of m.sources ?? []) {
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(s);
    }
  }
  return out;
}

/** A display option for a native select or `cw-combobox`. The value is an ID, not a label. */
export interface CatalogOption {
  value: string;
  label: string;
  description: string;
}

/** Only display metadata is needed. No prices, credentials or runtime host. */
export interface ModelChoice {
  id: string;
  name?: string;
  contextWindow?: bigint | number;
  sources?: readonly string[];
}

/** A caller-supplied provider. Omit models if the list has not been loaded. */
export interface ProviderChoice {
  id: string;
  name: string;
  type?: string;
  models?: readonly (ModelChoice | string)[];
}

/**
 * Build provider choices in display-name order, keeping the caller's array intact.
 * Supply distinct IDs. This formats the supplied list without checking availability,
 * discovering endpoints or selecting a provider.
 */
export function providerOptions(providers: readonly ProviderChoice[]): CatalogOption[] {
  return [...providers]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((provider) => {
      const models = provider.models;
      const sources = providerSources(provider);
      return {
        value: provider.id,
        label: provider.name || provider.id,
        description: [provider.type, models && `${models.length} models`, formatSources(sources)]
          .filter(Boolean)
          .join(" · "),
      };
    });
}

/**
 * Format one provider's catalog entries or discovered IDs in caller order.
 * Keep the selected provider ID alongside the model ID: different providers
 * may use the same model ID. Rebuild the choices when the provider changes.
 *
 * @param models - Model IDs or catalog entries. No discovery is performed.
 * @param providerName - Optional display prefix, never part of the option value.
 */
export function modelOptions(
  models: readonly (ModelChoice | string)[],
  providerName = "",
): CatalogOption[] {
  return models.map((entry) => {
    const model = typeof entry === "string" ? { id: entry } : entry;
    const context = model.contextWindow ? `${Math.round(Number(model.contextWindow) / 1000)}K` : "";
    return {
      value: model.id,
      label: model.name || model.id,
      description: [providerName, context, formatSources(model.sources)]
        .filter(Boolean)
        .join(" · "),
    };
  });
}

/** Extract hostname (without port) from a URL. Returns "" for blank
 * input or malformed strings — callers should treat empty as "unknown"
 * rather than "same as other empty". */
export function hostOf(u: string): string {
  if (!u) return "";
  try {
    return new URL(u).hostname.toLowerCase();
  } catch {
    return "";
  }
}
