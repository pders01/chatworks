import type { SlashCommand } from "@jpahd/chatworks/slash";

export const gardenCommands: readonly SlashCommand[] = [
  {
    trigger: "plan",
    label: "/plan",
    hint: "Open a planting plan",
    example: "/plan North Bed",
    kind: "action",
    suggest: () => [
      { label: "North Bed", value: "North Bed", description: "Herbs" },
      { label: "South Bed", value: "South Bed", description: "Tomatoes" },
    ],
  },
  {
    trigger: "ask",
    label: "/ask",
    hint: "Send a question",
    example: "/ask when to sow?",
    kind: "passthrough",
  },
  {
    trigger: "commands",
    label: "/commands",
    hint: "List garden commands",
    example: "/commands",
    kind: "help",
  },
];
