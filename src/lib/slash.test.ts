import { describe, expect, test } from "bun:test";
import {
  parseSlashAction,
  matchActionArgContext,
  splitArgPartial,
  type SlashCommand,
} from "./slash.js";

const commands: SlashCommand[] = [
  {
    trigger: "team:plan",
    command: "plan",
    kind: "action",
    label: "/team:plan",
    hint: "Open a plan",
    example: "/team:plan North Bed",
    suggest: () => [],
  },
  {
    trigger: "ask",
    kind: "passthrough",
    label: "/ask",
    hint: "Send a question",
    example: "/ask when?",
  },
  {
    trigger: "commands",
    kind: "help",
    label: "/commands",
    hint: "List commands",
    example: "/commands",
  },
  { trigger: "help", kind: "action", label: "/help", hint: "Get support", example: "/help" },
];

describe("parseSlashAction", () => {
  test.each(["", "ordinary text", "/model garden", "/profile Default", "/help", "/diff main"])(
    "has no implicit action for %s",
    (text) => expect(parseSlashAction(text)).toBeNull(),
  );

  test("preserves a multi-word argument and maps the action name", () => {
    expect(parseSlashAction("  /team:plan\tNorth Bed  ", commands)).toEqual({
      command: "plan",
      args: ["North Bed"],
    });
  });

  test("help is not a reserved action name", () => {
    expect(parseSlashAction("/help", commands)).toEqual({ command: "help", args: [] });
  });

  test.each([
    "/commands",
    "/ask now",
    "/unknown",
    "/team:plan\nnotes",
    "/team:plan a\r\nb",
    "/team:plan-more",
  ])("does not dispatch %s", (text) => expect(parseSlashAction(text, commands)).toBeNull());
});

describe("matchActionArgContext", () => {
  test("matches only commands that supply suggestions", () => {
    expect(matchActionArgContext("/team:plan ")).toBeNull();
    expect(matchActionArgContext("/team:plan", commands)).toBeNull();
    expect(matchActionArgContext("/ask ", commands)).toBeNull();
    expect(matchActionArgContext(" /team:plan ", commands)).toEqual({
      command: commands[0],
      partial: "",
    });
    expect(matchActionArgContext("/team:plan North B", commands)?.partial).toBe("North B");
    expect(matchActionArgContext("/team:plan a\nb", commands)).toBeNull();
  });
});

describe("splitArgPartial", () => {
  test("whole keeps spaces", () => {
    expect(splitArgPartial("whole", "North Bed")).toEqual({
      priorArgs: [],
      currentToken: "North Bed",
    });
  });
  test.each([
    ["", [], ""],
    ["north", [], "north"],
    ["north  bed\tseed", ["north", "bed"], "seed"],
    ["north bed ", ["north", "bed"], ""],
  ] as const)("word splits %s", (partial, priorArgs, currentToken) => {
    expect(splitArgPartial("word", partial)).toEqual({ priorArgs: [...priorArgs], currentToken });
  });
});
