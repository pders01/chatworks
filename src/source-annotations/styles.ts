import { css } from "lit";
import { annotationStyles } from "./annotation-item.js";

/** Self-contained presentation. Only --sa-* variables are part of the public API. */
export const panelStyles = css`
  ${annotationStyles}
  :host(:not([active])) {
    display: none;
  }
  *,
  *::before,
  *::after {
    box-sizing: border-box;
  }
  .panel {
    display: flex;
    flex-direction: column;
    min-block-size: 0;
    block-size: 100%;
    overflow: auto;
  }
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 1rem;
    padding: 1rem 1.25rem;
    border-block-end: 1px solid var(--_sa-border);
  }
  header > div:first-child {
    display: grid;
    min-inline-size: 0;
    gap: 0.125rem;
  }
  header strong,
  .source-identity h2 {
    margin: 0;
    overflow-wrap: anywhere;
    font: 500 0.8125rem/1.5 var(--_sa-mono);
    letter-spacing: -0.015em;
  }
  .source-identity {
    flex: 1 1 12rem;
  }
  .source-facts {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.75rem;
    color: var(--_sa-secondary);
    font-size: 0.75rem;
  }
  .source-context {
    max-inline-size: 100%;
    min-inline-size: 0;
  }
  .source-context p {
    max-inline-size: 70ch;
    overflow-wrap: anywhere;
  }
  .source-context summary {
    font-family: var(--_sa-mono);
  }
  .header-actions,
  .filter {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }
  .header-actions {
    margin-inline-start: auto;
  }
  .filter {
    font-size: 0.75rem;
    color: var(--_sa-secondary);
  }
  button,
  input,
  select,
  textarea {
    color: inherit;
    font: inherit;
    background: var(--_sa-bg);
    border: 1px solid var(--_sa-border);
    border-radius: 6px;
  }
  button,
  input,
  select {
    min-block-size: 2rem;
    padding: 0.25rem 0.625rem;
    font-size: 0.75rem;
  }
  button {
    cursor: pointer;
    font-weight: 500;
  }
  button:hover:not(:disabled) {
    background: var(--_sa-muted);
    border-color: color-mix(in srgb, var(--_sa-secondary) 50%, var(--_sa-border));
  }
  button:disabled {
    cursor: not-allowed;
    opacity: 0.5;
  }
  :is(button, input, select, textarea, summary, .source-scroll):focus-visible {
    outline: 2px solid var(--_sa-accent);
    outline-offset: 3px;
  }
  .primary {
    color: var(--_sa-on-accent);
    background: var(--_sa-accent);
    border-color: var(--_sa-accent);
  }
  .primary:hover:not(:disabled) {
    color: var(--_sa-on-accent);
    background: var(--_sa-accent);
    filter: brightness(0.94);
  }
  label {
    color: var(--_sa-secondary);
    font-size: 0.75rem;
  }
  textarea {
    display: block;
    inline-size: 100%;
    min-block-size: 6rem;
    padding: 0.75rem;
    resize: vertical;
    font-size: 0.875rem;
    line-height: 1.6;
    color: var(--_sa-text);
  }
  .scope {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem 1rem;
    padding: 0.75rem 1.25rem;
    border-block-end: 1px solid var(--_sa-border);
    font-size: 0.75rem;
    overflow-wrap: anywhere;
  }
  .scope span,
  .state,
  .create-note {
    color: var(--_sa-secondary);
  }
  .notice {
    padding: 0.875rem 1.25rem;
    font-size: 0.8125rem;
    overflow-wrap: anywhere;
  }
  .error {
    color: var(--_sa-danger);
    background: color-mix(in srgb, var(--_sa-danger) 6%, var(--_sa-bg));
    border-block-end: 1px solid color-mix(in srgb, var(--_sa-danger) 20%, var(--_sa-border));
  }
  .warning {
    color: var(--_sa-warning);
    background: color-mix(in srgb, var(--_sa-warning) 6%, var(--_sa-bg));
  }
  .state,
  .create-note {
    margin: 0;
    padding: 1rem 1.25rem;
    font-size: 0.8125rem;
  }
  .items {
    display: grid;
    gap: 0.875rem;
    padding: 1.25rem;
  }
  .actions .danger {
    color: var(--_sa-danger);
    margin-inline-start: auto;
  }
  .create {
    margin: 0 1.25rem 1.25rem;
    background: var(--_sa-surface);
  }
  .create h3,
  .create p {
    margin: 0;
  }
  .create h3,
  .source-create h3 {
    font-size: 0.875rem;
    font-weight: 600;
  }
  .create p {
    color: var(--_sa-secondary);
    font-size: 0.8125rem;
  }
  .create label,
  .source-create label {
    display: grid;
    gap: 0.375rem;
  }
  .range label {
    flex: 1 1 7rem;
    min-inline-size: 0;
  }
  .range input {
    inline-size: 100%;
  }
  .preview {
    padding: 0.75rem;
    border: 1px solid var(--_sa-border);
    border-radius: 6px;
  }
  .preview > span {
    color: var(--_sa-secondary);
    font-size: 0.75rem;
  }
  .selection-hint {
    display: flex;
    align-items: center;
    margin: 0;
    color: var(--_sa-secondary);
  }
  /* Reserve the action row before a text drag starts: showing Add must not
     move source lines away from the pointer midway through a native selection. */
  .selection-hint,
  .selection-tools {
    min-block-size: calc(3.5rem + 1px);
    padding: 0.75rem 1.25rem;
    font-size: 0.75rem;
  }
  .source-scroll {
    min-inline-size: 0;
    overflow: auto;
    overscroll-behavior-inline: contain;
  }
  .source-document {
    min-inline-size: 100%;
    padding-block: 1rem;
  }
  .source-row {
    display: grid;
    grid-template-columns: 3.75rem minmax(0, 1fr);
    min-inline-size: max-content;
    align-items: start;
  }
  .source-row.selected {
    background: color-mix(in srgb, var(--_sa-accent) 9%, var(--_sa-bg));
  }
  .gutter {
    inline-size: 100%;
    min-block-size: var(--sa-line-height, 1.5rem);
    padding: 0 0.75rem;
    color: var(--_sa-secondary);
    background: transparent;
    border: 0;
    border-inline-end: 1px solid var(--_sa-border);
    border-radius: 0;
    font: var(--sa-code-size, 0.8125rem)/var(--sa-line-height, 1.5rem) var(--_sa-mono);
    text-align: end;
    user-select: none;
  }
  .gutter:focus-visible {
    outline-offset: -2px;
  }
  .source-code {
    display: block;
    min-block-size: var(--sa-line-height, 1.5rem);
    padding-inline: 1.25rem;
    font: var(--sa-code-size, 0.8125rem)/var(--sa-line-height, 1.5rem) var(--_sa-mono);
    white-space: pre;
    tab-size: 2;
  }
  .syntax-keyword {
    color: var(--sa-syntax-keyword, var(--_sa-accent));
  }
  .syntax-string {
    color: var(--sa-syntax-string, light-dark(#357149, #97cba6));
  }
  .syntax-number {
    color: var(--sa-syntax-number, var(--_sa-warning));
  }
  .syntax-comment {
    color: var(--_sa-secondary);
    font-style: italic;
  }
  .syntax-identifier {
    color: var(--_sa-text);
  }
  .selection-tools,
  .annotation-jumps,
  .page-nav {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem 0.75rem;
    color: var(--_sa-secondary);
    border-block-end: 1px solid var(--_sa-border);
  }
  .selection-tools {
    justify-content: space-between;
    background: var(--_sa-surface);
  }
  .annotation-jumps,
  .page-nav {
    padding: 0.75rem 1.25rem;
    font-size: 0.75rem;
  }
  .page-nav {
    justify-content: center;
    border-block-start: 1px solid var(--_sa-border);
  }
  .empty-source {
    margin: 0;
    padding: 3rem 1.25rem;
    color: var(--_sa-secondary);
    text-align: center;
  }
  .virtual-annotation {
    display: grid;
    grid-template-columns: 3.75rem minmax(0, 1fr);
    min-inline-size: 0;
    margin-block: 0.625rem;
    border-block: 1px solid var(--_sa-border);
    background: var(--_sa-surface);
  }
  .virtual-marker {
    padding: 1rem 0.75rem;
    color: var(--_sa-accent);
    border-inline-end: 1px solid var(--_sa-border);
    text-align: end;
    font: 0.8125rem/1.5 var(--_sa-mono);
    user-select: none;
  }
  .virtual-content {
    display: grid;
    min-inline-size: 0;
    gap: 0.5rem;
    padding: 1rem 1.25rem;
  }
  .virtual-content .body {
    max-inline-size: 86ch;
    font-size: 0.875rem;
  }
  .virtual-content textarea {
    min-block-size: 8rem;
  }
  .note-details .provenance {
    margin-block: 0.75rem;
  }
  .note-details .actions {
    margin-block-start: 0.875rem;
  }
  .source-create {
    display: grid;
    min-inline-size: 0;
    gap: 1rem;
    margin: 0.75rem 1.25rem 1rem 3.75rem;
    padding: 1.25rem;
    border: 1px solid var(--_sa-accent);
    border-radius: 8px;
    background: var(--_sa-bg);
  }
  .source-create h3 {
    margin: 0;
  }
  .source-create textarea {
    min-block-size: 8rem;
  }
  .source-create details > label {
    margin-block-start: 0.5rem;
  }
  .stale-notes {
    margin: 1rem 1.25rem;
    border: 1px solid var(--_sa-border);
    border-radius: 8px;
    background: var(--_sa-surface);
  }
  .stale-notes > summary {
    inline-size: 100%;
    padding: 1rem;
  }
  .stale-notes > p {
    margin: 0;
    padding: 0 1rem 0.5rem;
    color: var(--_sa-secondary);
    font-size: 0.75rem;
  }
  .stale-notes .items {
    padding: 0.5rem 1rem 1rem;
  }
  @container source-annotations (inline-size < 560px) {
    header {
      padding: 1rem;
      gap: 0.75rem;
    }
    .header-actions {
      margin-inline-start: 0;
    }
    .scope {
      display: grid;
    }
    .source-create {
      margin-inline: 1rem;
      padding: 1rem;
    }
    .source-row,
    .virtual-annotation {
      grid-template-columns: 3rem minmax(0, 1fr);
    }
    .source-code {
      padding-inline: 1rem;
    }
    .virtual-content {
      padding: 1rem;
    }
    .actions {
      gap: 0.5rem;
    }
    .actions button {
      min-block-size: 2.25rem;
    }
  }
  @media (pointer: coarse) {
    button:not(.gutter),
    select {
      min-block-size: 2.5rem;
    }
    .selection-hint,
    .selection-tools {
      min-block-size: calc(4rem + 1px);
    }
  }
  @media (forced-colors: active) {
    .source-row.selected {
      outline: 1px solid Highlight;
      outline-offset: -1px;
    }
  }
`;
