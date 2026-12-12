import { css } from "lit";
import { browserStyles } from "../styles.js";

/** Keep the repository focus hook without replacing native control chrome. */
export const repositoryStyles = css`
  ${browserStyles}
  :focus-visible {
    outline-color: var(--cw-repository-accent, currentColor);
  }
`;
