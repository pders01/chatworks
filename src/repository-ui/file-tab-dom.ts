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
  const cell = root.querySelector<HTMLElement>(`[id="${fileTabDomId(id)}"]`)?.closest(".file-tab");
  const strip = cell?.closest<HTMLElement>(".file-tabs");
  if (!cell || !strip || strip.scrollWidth <= strip.clientWidth) return;

  // Scroll only the strip. A host may select a tab far below the page viewport.
  const box = cell.getBoundingClientRect();
  const viewport = strip.getBoundingClientRect();
  const left = box.left - viewport.left;
  const right = box.right - viewport.right;
  if (left < 0 && right < 0) strip.scrollLeft += Math.max(left, right);
  if (left > 0 && right > 0) strip.scrollLeft += Math.min(left, right);
}
