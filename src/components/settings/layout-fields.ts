import { css, html } from "lit";

/** Layout fields editable by `cw-layout-preferences`. */
export type SettingKey = "sidebar-width" | "content-max-width" | "font-size";

const fields = [
  { key: "sidebar-width", label: "Sidebar width", min: 180, max: 450, step: 1, initial: 260 },
  {
    key: "content-max-width",
    label: "Content max width",
    min: 600,
    max: 1400,
    step: 20,
    initial: 820,
  },
  { key: "font-size", label: "Font size", min: 60, max: 120, step: 1, initial: 84 },
] as const;

export function layoutFields(
  read: (key: SettingKey) => string | undefined,
  change: (key: SettingKey, value: string) => void,
) {
  return fields.map(({ key, label, min, max, step, initial }) => {
    const font = key === "font-size";
    const raw = read(key);
    const valid = raw && (font ? /^\d+(?:\.\d+)?rem$/ : /^\d+px$/).test(raw);
    const number = valid ? parseFloat(raw) * (font ? 100 : 1) : initial;
    // Keep the text and accessible value in sync with native clamping and steps.
    const value = Math.max(min, Math.min(max, min + Math.round((number - min) / step) * step));
    const display = value + (font ? "%" : "px");
    return html`<div class="setting-row" part="setting-row">
      <label for=${key} part="setting-label">${label}</label>
      <div class="setting-control" part="setting-control">
        <input
          id=${key}
          type="range"
          min=${min}
          max=${max}
          step=${step}
          .value=${String(value)}
          aria-valuetext=${display}
          @input=${(event: Event) => {
            const next = (event.currentTarget as HTMLInputElement).valueAsNumber;
            change(key, font ? (next / 100).toFixed(2) + "rem" : next + "px");
          }}
        />
        <span class="setting-value" part="setting-value">${display}</span>
      </div>
    </div>`;
  });
}

export const layoutStyles = css`
  .setting-row,
  .setting-control {
    display: flex;
    align-items: center;
    gap: var(--space-2, 0.5rem);
  }
  .setting-row {
    flex-wrap: wrap;
    justify-content: space-between;
    padding-block: var(--space-2, 0.5rem);
  }
  /* Use the same wrap point for every label, even with a larger host font. */
  .setting-row label {
    flex: 1 0 min(10em, 100%);
    overflow-wrap: anywhere;
  }
  .setting-control {
    flex: 0 1 14em;
    min-inline-size: 0;
  }
  .setting-control input {
    flex: 1;
    inline-size: 100%;
    min-inline-size: 0;
    min-block-size: 2rem;
  }
  .setting-value {
    min-inline-size: 4.5em;
    text-align: end;
    font-variant-numeric: tabular-nums;
  }
`;
