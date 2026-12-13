/**
 * Match commands supplied to the composer. Without a command list, slash-prefixed
 * input is ordinary message text.
 *
 * @module slash
 */

/** Actions emit gc:slash-action, help opens the command list, and passthrough sends text. */
export type SlashCommandKind = "action" | "help" | "passthrough";

/** Replace the whole argument (including spaces) or just the current word. */
export type ArgCompletionMode = "whole" | "word";

export interface ArgSuggestion {
  /** Text to insert, not necessarily the display label. */
  value: string;
  label: string;
  description?: string;
}

export interface SlashCommand {
  /** Unique command name without the leading slash. */
  trigger: string;
  label: string;
  hint: string;
  example: string;
  kind: SlashCommandKind;
  /** Stable action name, if different from the visible trigger. */
  command?: string;
  category?: string;
  /** Defaults to whole when suggestions are supplied. */
  argCompletion?: ArgCompletionMode;
  /**
   * Offer candidates while typing. The composer filters labels and values
   * against the current token. Accepting a suggestion does not submit it.
   */
  suggest?: (args: {
    priorArgs: readonly string[];
    currentToken: string;
  }) => readonly ArgSuggestion[] | Promise<readonly ArgSuggestion[]>;
}

export interface ParsedAction {
  command: string;
  /** The entire argument as one string, or an empty array when absent. */
  args: string[];
}

export interface ActionArgContext {
  command: SlashCommand;
  partial: string;
}

/** Match a configured argument provider after the command and its first space. */
export function matchActionArgContext(
  line: string,
  commands: readonly SlashCommand[] = [],
): ActionArgContext | null {
  const match = line.match(/^[ \t]*\/(\S+)[ \t]+([^\r\n]*)$/);
  if (!match) return null;
  const command = commands.find((c) => c.trigger === match[1]);
  return command?.suggest ? { command, partial: match[2] } : null;
}

/** Separate completed words from the portion being edited. */
export function splitArgPartial(
  mode: ArgCompletionMode,
  partial: string,
): { priorArgs: string[]; currentToken: string } {
  if (mode === "whole") return { priorArgs: [], currentToken: partial };
  const words = partial.trimStart().split(/\s+/);
  const currentToken = words.pop() ?? "";
  return { priorArgs: words, currentToken };
}

/** Only an explicitly configured, single-line action replaces message submission. */
export function parseSlashAction(
  raw: string,
  commands: readonly SlashCommand[] = [],
): ParsedAction | null {
  const match = raw.trim().match(/^\/(\S+)(?:[ \t]+([^\r\n]*))?$/);
  if (!match) return null;
  const spec = commands.find((c) => c.trigger === match[1]);
  if (spec?.kind !== "action") return null;
  return { command: spec.command ?? spec.trigger, args: match[2] ? [match[2]] : [] };
}
