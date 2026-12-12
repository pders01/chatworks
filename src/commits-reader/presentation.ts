import { css } from "lit";
import { browserStyles } from "../styles.js";

/** Both history surfaces inherit the page unless a reader override is supplied. */
export const componentPresentation = css`
  ${browserStyles}
  :host {
    color: var(--reader-text, inherit);
    background: var(--reader-surface, transparent);
    font-family: var(--reader-font, inherit);
    --_reader-border: var(--reader-border, var(--_cw-border));
    --_reader-muted: var(--reader-muted, var(--_cw-muted));
    --_reader-selected: var(--reader-selected, color-mix(in srgb, currentColor 10%, transparent));
  }
  :focus-visible {
    outline-color: var(--reader-focus, currentColor);
  }
`;
