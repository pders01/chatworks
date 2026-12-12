/** Review navigation only; editor buffers, drafts and source positions remain host-owned. */
export interface FileTab {
  id: string;
  label: string;
  description: string;
}

export function fileTabDomId(id: string): string {
  return `file-tab-${encodeURIComponent(id)}`;
}

export function revealFileTab(root: ParentNode, id: string): void {
  // Reveal the close control as well as the label, especially on touch screens.
  root
    .querySelector<HTMLElement>(`[id="${fileTabDomId(id)}"]`)
    ?.closest(".file-tab")
    ?.scrollIntoView({ block: "nearest", inline: "nearest" });
}
