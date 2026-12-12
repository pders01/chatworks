import { css } from "lit";

/** Shared shadow-root defaults. Text and color scheme belong to the document. */
export const browserStyles = css`
  :host {
    /* Keep the public hooks inheritable, including through nested elements. */
    --_cw-border: var(--cw-border-color, color-mix(in srgb, currentColor 25%, transparent));
    --_cw-muted: var(--cw-muted-color, color-mix(in srgb, currentColor 78%, transparent));
  }

  /* Keep hidden effective even with host layout rules. Let the browser reveal search matches. */
  :host([hidden]:not([hidden="until-found" i])) {
    display: none !important;
  }

  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }

  button,
  input,
  textarea,
  select {
    font: inherit;
  }

  /* The platform's gray placeholder can be too dim on dark native fields. */
  ::placeholder {
    color: color-mix(in srgb, currentColor 76%, transparent);
    opacity: 1;
  }

  summary {
    cursor: pointer;
  }

  button {
    min-block-size: 2.25rem;
    min-inline-size: 2.25rem;
  }

  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]),
  textarea,
  select {
    min-block-size: 2.25rem;
  }

  button:not(:disabled),
  select:not(:disabled),
  input:is([type="checkbox"], [type="radio"], [type="range"]):not(:disabled) {
    cursor: pointer;
  }

  button:disabled,
  input:disabled,
  textarea:disabled,
  select:disabled {
    cursor: not-allowed;
  }

  :focus-visible {
    outline: 2px solid currentColor;
    outline-offset: 2px;
  }

  code,
  kbd,
  pre,
  samp {
    font-family: ui-monospace, "SFMono-Regular", Consolas, "Liberation Mono", monospace;
  }
`;
