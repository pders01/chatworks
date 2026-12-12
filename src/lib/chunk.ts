/**
 * Construct or consume streamed chat chunks without a transport or a UI.
 *
 * @module chunk
 */
// Constructor helpers for MessageChunk. Hand-building the nested
// `{ kind: { case, value } }` discriminated-union shape that bufbuild
// codegen produces is awkward in from-scratch ChatHost implementations.
// These thin wrappers make sendMessage bodies readable.

import type { Turn } from "./chat-types.js";
import type {
  Done,
  KnowledgeCardHit,
  MessageChunk,
  Started,
  ToolCall,
  ToolResult,
} from "../host.js";

/** A single in-progress exchange, scoped by the caller to one request. */
export interface TurnPair {
  user: Turn;
  assistant: Turn;
}

/**
 * Apply one ordered chunk to the current pair without mutating either input.
 * Start with an empty streaming assistant turn. Supply the latest pair on each
 * call so user changes to disclosure state survive incoming tokens.
 *
 * The caller owns stream identity, cancellation, failures outside the stream,
 * and session navigation. Unknown chunks and unmatched tool results are ignored.
 * Content remains plain text: this does not parse Markdown or produce trusted HTML.
 */
export function applyMessageChunk(pair: TurnPair, { kind }: MessageChunk): TurnPair {
  const { user, assistant } = pair;
  const update = (patch: Partial<Turn>): TurnPair => ({
    user,
    assistant: { ...assistant, ...patch },
  });
  switch (kind.case) {
    case "started": {
      const { userMessageId, warnings } = kind.value;
      return {
        user: {
          ...user,
          id: userMessageId || user.id,
          ...(warnings.length ? { warnings: [...warnings] } : {}),
        },
        assistant,
      };
    }
    case "token":
      return update({ content: assistant.content + kind.value, html: undefined });
    case "thinking":
      return update({ thinking: (assistant.thinking ?? "") + kind.value });
    case "toolCall":
      return update({
        tools: [
          ...(assistant.tools ?? []),
          {
            id: kind.value.id,
            name: kind.value.name,
            argsJson: kind.value.argsJson,
            state: "running",
          },
        ],
      });
    case "toolResult": {
      const result = kind.value;
      if (!assistant.tools?.some((tool) => tool.id === result.id)) return pair;
      return update({
        tools: assistant.tools.map((tool) =>
          tool.id === result.id
            ? { ...tool, state: result.isError ? "error" : "done", content: result.content }
            : tool,
        ),
      });
    }
    case "cardHit":
      return update({
        content: kind.value.answerMd,
        html: undefined,
        model: `${kind.value.model} · cached`,
        streaming: false,
      });
    case "done": {
      const done = kind.value;
      return {
        user:
          done.userMessageId && done.userMessageId !== user.id
            ? { ...user, id: done.userMessageId }
            : user,
        assistant: {
          ...assistant,
          id: done.assistantMessageId || assistant.id,
          streaming: false,
          model: done.model,
          tokensIn: Number(done.tokenCountIn) || 0,
          tokensOut: Number(done.tokenCountOut) || 0,
          ...(done.error
            ? {
                error: done.error,
                content: assistant.content || `⚠ ${done.error}`,
                html: undefined,
              }
            : {}),
        },
      };
    }
    default:
      return pair;
  }
}

/** Build chunks for a host or an in-memory stream. */
export const chunk = {
  token: (value: string): MessageChunk => ({
    kind: { case: "token", value },
  }),
  thinking: (value: string): MessageChunk => ({
    kind: { case: "thinking", value },
  }),
  started: (value: Started): MessageChunk => ({
    kind: { case: "started", value },
  }),
  done: (value: Done): MessageChunk => ({
    kind: { case: "done", value },
  }),
  cardHit: (value: KnowledgeCardHit): MessageChunk => ({
    kind: { case: "cardHit", value },
  }),
  toolCall: (value: ToolCall): MessageChunk => ({
    kind: { case: "toolCall", value },
  }),
  toolResult: (value: ToolResult): MessageChunk => ({
    kind: { case: "toolResult", value },
  }),
};
