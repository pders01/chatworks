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
            <path class="node" d=${`M ${node.lane * 12 + 6} 22 h 0`}></path>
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
  }
  li > button {
    display: flex;
    gap: 10px;
    align-items: center;
    width: 100%;
    min-height: 58px;
    padding: 6px 10px;
    border: 1px solid transparent;
    color: inherit;
    background: transparent;
    text-align: start;
  }
  li > button:hover {
    background: color-mix(in srgb, currentColor 6%, transparent);
  }
  li > button:focus-visible {
    outline-offset: -2px;
  }
  li > button[aria-pressed="true"] {
    border-inline-start-color: var(--reader-focus, currentColor);
    background: var(--_reader-selected);
  }
  @media (forced-colors: active) {
    /* Transparent borders become visible on every row. Keep the graph aligned. */
    li > button[aria-pressed="true"] {
      border-inline-start-width: 4px;
      padding-inline-start: 7px;
    }
  }
  li > button span {
    min-width: 0;
  }
  li strong {
    display: block;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-weight: 600;
  }
  li small {
    overflow-wrap: anywhere;
    display: block;
    margin-top: 3px;
    color: var(--_reader-muted);
    font-size: 0.875em;
    font-weight: 400;
  }
  svg {
    align-self: stretch;
    flex-shrink: 0;
    /* Bridge the row's 6px padding and 1px border so parent edges meet. */
    margin-block: -7px;
    min-height: 58px;
    color: var(--reader-focus, currentColor);
  }
  svg path {
    fill: none;
    stroke: currentColor;
    stroke-width: 1.25;
    vector-effect: non-scaling-stroke;
  }
  /* A round cap on a zero-length segment stays circular as rows stretch. */
  svg .node {
    stroke-width: 6;
    stroke-linecap: round;
  }
`;
