import type { Branch } from "../../host.js";

export interface ArgSuggestion {
  value: string;
  label: string;
  description?: string;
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
