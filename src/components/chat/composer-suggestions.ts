import type { Branch, LlmConfigHost } from "../../host.js";
import { buildAvailabilityContext, formatSources, isProviderAvailable } from "../../lib/catalog.js";

export interface ArgSuggestion {
  value: string;
  label: string;
  description?: string;
}

// These functions do not own any menu state or caches. The composer accepts results
// only while the host, repository and active completion still match the request.
export async function profileSuggestions(
  host: Pick<LlmConfigHost, "listProfiles">,
): Promise<ArgSuggestion[]> {
  const resp = await host.listProfiles({});
  return (resp.profiles ?? []).map((p) => ({
    value: p.name,
    label: p.name,
    description: `${p.backend} · ${p.model || "backend default"}`,
  }));
}

// Prefer a discovered local model to a duplicate catalog ID. Do not suggest
// providers the current configuration cannot call.
export async function modelSuggestions(
  host: Pick<
    LlmConfigHost,
    "getProviderCatalog" | "discoverLocalEndpoints" | "listProfiles" | "getConfig"
  >,
): Promise<ArgSuggestion[]> {
  const [catResp, localResp, profilesResp, configResp] = await Promise.all([
    host.getProviderCatalog({}).catch(() => null),
    host.discoverLocalEndpoints({}).catch(() => null),
    host.listProfiles({}).catch(() => null),
    host.getConfig({}).catch(() => null),
  ]);
  const ctx = buildAvailabilityContext(
    localResp?.endpoints ?? [],
    profilesResp?.profiles ?? [],
    configResp?.entries ?? [],
  );
  const seen = new Set<string>();
  const out: ArgSuggestion[] = [];
  for (const ep of localResp?.endpoints ?? []) {
    for (const id of ep.models ?? []) {
      if (seen.has(id)) continue;
      seen.add(id);
      out.push({ value: id, label: id, description: `${ep.name} (local)` });
    }
  }
  for (const prov of catResp?.providers ?? []) {
    if (!isProviderAvailable(prov, ctx)) continue;
    for (const m of prov.models ?? []) {
      if (seen.has(m.id)) continue;
      seen.add(m.id);
      const sourceTag = formatSources(m.sources);
      out.push({
        value: m.id,
        label: m.name || m.id,
        description: sourceTag ? `${prov.name} · ${sourceTag}` : prov.name,
      });
    }
  }
  return out;
}

export function diffSuggestions(branches: Branch[] = [], tags: Branch[] = []): ArgSuggestion[] {
  const shortcuts: ArgSuggestion[] = [
    { value: "HEAD", label: "HEAD", description: "latest commit" },
    { value: "HEAD~1", label: "HEAD~1", description: "one commit back" },
    { value: "HEAD~3", label: "HEAD~3", description: "three commits back" },
    { value: "HEAD~5", label: "HEAD~5", description: "five commits back" },
    { value: "HEAD~10", label: "HEAD~10", description: "ten commits back" },
  ];
  const names = new Set<string>();
  const ambiguous = new Set<string>();
  for (const { name } of [...branches, ...tags]) {
    if (names.has(name)) ambiguous.add(name);
    names.add(name);
  }
  const suggestions = (entries: Branch[], kind: "heads" | "tags") =>
    entries.flatMap(({ name, fullRef, subject }) => {
      // A legacy display name may already be shortened to heads/foo or tags/foo.
      if (
        fullRef
          ? !fullRef.startsWith(`refs/${kind}/`)
          : ambiguous.has(name) || /^(refs|heads|tags|remotes)\//.test(name)
      )
        return [];
      const ref = fullRef || name;
      if (!ref || /\s|\]|\.\./.test(ref)) return [];
      // A bare argument containing "/" is a file path in the /diff grammar.
      return [
        {
          value: `${ref}..HEAD`,
          label: name,
          description: kind === "tags" ? "tag" : subject || "branch",
        },
      ];
    });
  return [...shortcuts, ...suggestions(branches, "heads"), ...suggestions(tags, "tags")];
}
