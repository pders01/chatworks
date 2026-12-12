import { css, html } from "lit";
import { repeat } from "lit/directives/repeat.js";
import { layoutGraph, type GraphCommitInput } from "../lib/commit-graph.js";

/** One visible row. Only the full SHA identifies a commit; shortSha is a display label. */
export interface CommitSummary extends GraphCommitInput {
  message: string;
  authorName: string;
  shortSha?: string;
}

export function visibleCommits(commits: readonly CommitSummary[], filter: string) {
  const query = filter.trim().toLowerCase();
  return commits.filter(
    (c) =>
      !query ||
      c.message.toLowerCase().includes(query) ||
      c.authorName.toLowerCase().includes(query) ||
      c.sha.toLowerCase().startsWith(query),
  );
}

export function commitRows(
  commits: readonly CommitSummary[],
  selected: string | undefined,
  select: (sha: string) => (event: Event) => void,
) {
  const graph = layoutGraph(commits);
  const rows = new Map(commits.map((commit, index) => [commit.sha, graph.nodes[index]]));
  const width = (graph.maxLane + 1) * 12;
  // Build each visible edge once. Several children can share the same
  // parent lane, so don't draw the same vertical segment repeatedly.
  const paths = graph.nodes.map(() => new Set<string>());
  for (const child of graph.nodes) {
    const x = child.lane * 12 + 6;
    for (const sha of child.parents) {
      const parent = rows.get(sha);
      if (!parent) {
        paths[child.row].add(`M ${x} 22 L ${x} 44`);
        continue;
      }
      if (parent.row <= child.row) continue;
      const px = parent.lane * 12 + 6;
      paths[child.row].add(`M ${x} 22 L ${px} 44`);
      for (let i = child.row + 1; i < parent.row; i++) paths[i].add(`M ${px} 0 L ${px} 44`);
      paths[parent.row].add(`M ${px} 0 L ${px} 22`);
    }
  }
  return repeat(
    commits,
    (c) => c.sha,
    (commit, row) => {
      const node = graph.nodes[row];
      return html`<li>
        <button
          type="button"
          part="commit"
          aria-pressed=${selected === commit.sha}
          @click=${select(commit.sha)}
        >
          <svg
            part="graph"
            aria-hidden="true"
            width=${Math.min(width, 120)}
            viewBox=${`0 0 ${width} 44`}
            preserveAspectRatio="none"
          >
            <path d=${[...paths[row]].join(" ")}></path>
            <circle cx=${node.lane * 12 + 6} cy="22" r="3"></circle>
          </svg>
          <span
            ><strong part="message">${commit.message}</strong
            ><small part="byline"
              >${commit.shortSha || commit.sha.slice(0, 12)} · ${commit.authorName}</small
            ></span
          >
        </button>
      </li>`;
    },
  );
}

export const commitRowStyles = css`
  ol {
    list-style: none;
    margin: 0 -12px;
    padding: 0 6px;
    overflow: auto;
    flex: 1;
    min-height: 0;
    scrollbar-width: thin;
  }
  li > button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    min-height: 58px;
    padding: 6px 10px;
    border: 1px solid transparent;
    border-radius: 6px;
    background: transparent;
    text-align: start;
  }
  li > button[aria-pressed="true"] {
    border-color: var(--reader-border, var(--_row-border, #dce1dc));
    background: var(--reader-selected, var(--_row-selected, #eaf0eb));
  }
  li > button span {
    min-width: 0;
  }
  li strong {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 13px;
    font-weight: 500;
  }
  li small {
    overflow-wrap: anywhere;
    display: block;
    margin-top: 3px;
    color: var(--reader-muted, var(--_row-muted, #58665d));
    font-size: 11px;
    font-weight: 400;
  }
  svg {
    align-self: stretch;
    flex-shrink: 0;
    /* Bridge the row's 6px padding and 1px border so parent edges meet. */
    margin-block: -7px;
    min-height: 58px;
    color: var(--reader-focus, var(--_row-focus, #4e6b82));
  }
  svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.25;
  }
  svg circle {
    fill: currentColor;
  }
`;
