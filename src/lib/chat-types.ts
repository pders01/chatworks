/**
 * Construct a transcript from turns, attachment metadata and tool events without importing the wire protocol.
 *
 * @module chat-types
 */
// MessageRole mirrors the proto enum's numeric values without dragging
// in the gen/* module. Components use it both as a type and as a value
// (e.g. `t.role === MessageRole.USER`). Defined as a const-object so
// import { MessageRole } continues to behave as a runtime value.
export const MessageRole = {
  UNSPECIFIED: 0,
  USER: 1,
  ASSISTANT: 2,
  SYSTEM: 3,
} as const;
export type MessageRole = (typeof MessageRole)[keyof typeof MessageRole];

// A turn in the in-memory transcript. For messages loaded from history it
// maps 1:1 onto ChatMessage; for the in-flight assistant turn, `streaming`
// is true and `content` grows as tokens arrive.
//
// `html` is the DOMPurify-sanitized markdown rendering of `content`. We
// populate it lazily — once after streaming finishes for live turns, and
// immediately after load for historical turns. While a turn is actively
// streaming, `html` stays undefined and the UI falls back to plain text.
// Re-parsing markdown on every token would produce visual flicker (fenced
// code blocks opening and closing) and wastes work that would be invalidated
// on the next chunk.
/**
 * One message in the transcript. Replace the object when a new chunk arrives.
 * While streaming, use plain text and leave `html` unset.
 */
export type Turn = {
  id: string;
  role: MessageRole;
  content: string;
  model?: string;
  streaming?: boolean;
  /** Sanitized markup for the completed assistant turn. Never assign untrusted HTML. */
  html?: string;
  /** Reported input tokens. Omit if unknown; zero is displayed. */
  tokensIn?: number;
  /** Reported output tokens. Omit if unknown; zero is displayed. */
  tokensOut?: number;
  /**
   * Caller-formatted plain text for a reply, e.g. "Estimated €0.009".
   * Shown after streaming, with or without token counts. Blank labels are
   * omitted. This is display text only, never input to budgeting or consent.
   */
  costLabel?: string;
  /** A nonempty failure marks a stopped assistant response as incomplete, even without Retry. */
  error?: string;
  attachments?: ClientAttachment[];
  // Soft server-side notices ("images stripped — model doesn't support
  // vision"). Rendered below the user turn so the degradation is
  // visible without blocking the stream.
  warnings?: string[];
  // Agentic tool invocations the assistant triggered during this
  // turn, in the order they were emitted. A ToolEvent starts with
  // state="running" on the ToolCall chunk and flips to "done" on
  // the matching ToolResult. Rendered as a compact summary block
  // above the assistant prose; expand to see args + result.
  tools?: ToolEvent[];
  // Reasoning-model chain-of-thought accumulated during this turn.
  // Rendered as a collapsible "thinking" block above the reply.
  // Kept separate from `content` so the user's clipboard copy of
  // the assistant turn stays clean.
  thinking?: string;
  thinkingExpanded?: boolean;
};

export type ToolEvent = {
  id: string;
  name: string;
  argsJson: string;
  state: "running" | "done" | "error";
  content?: string;
  expanded?: boolean;
};

// AttachmentInfo is the transport-free display shape accepted by attachment
// components. ClientAttachment adds the upload bytes used by the composer.
export type AttachmentInfo = {
  mimeType: string;
  filename: string;
  size: number;
  url?: string;
};

// `url` is an object URL created once for image previews. We lean on
// browser-tab lifetime rather than bookkeeping revocations because upload caps
// keep total memory bounded.
export type ClientAttachment = AttachmentInfo & {
  data: Uint8Array;
};

// Per-model pricing in dollars per million tokens.
const MODEL_PRICING: Record<string, { in: number; out: number }> = {
  "claude-opus-4": { in: 15, out: 75 },
  "claude-sonnet-4": { in: 3, out: 15 },
  "gpt-4o": { in: 2.5, out: 10 },
};
const DEFAULT_PRICING = { in: 5, out: 15 };

/**
 * Format a rough USD estimate using a fixed table, not a provider catalog.
 * Matches model names by case-insensitive substring, so variants can inherit
 * another model's rates. Unrecognized names use $5 per million input tokens
 * and $15 per million output tokens, even for local or free models.
 *
 * Returns a display string such as `~$0.020` or `<$0.001`. Use only when
 * these assumptions are appropriate, never for billing or approval decisions.
 */
export function estimateCost(model: string, tokensIn: number, tokensOut: number): string {
  const key = Object.keys(MODEL_PRICING).find((k) => model.toLowerCase().includes(k));
  const rate = key ? MODEL_PRICING[key] : DEFAULT_PRICING;
  const cost = (tokensIn * rate.in + tokensOut * rate.out) / 1_000_000;
  if (cost < 0.001) return "<$0.001";
  return `~$${cost.toFixed(3)}`;
}

export function fmtNum(n: number): string {
  return n.toLocaleString("en-US");
}

export function fmtBytes(n: number): string {
  if (n < 1024) return `${n}B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)}KB`;
  return `${(n / 1024 / 1024).toFixed(1)}MB`;
}

// fmtToolSummary renders a one-line recap of a tool invocation that
// still reads at a glance: the top-level string args joined compactly.
export function fmtToolSummary(ev: ToolEvent): string {
  let parsed: Record<string, unknown> = {};
  try {
    parsed = ev.argsJson ? JSON.parse(ev.argsJson) : {};
  } catch {
    return ev.argsJson.slice(0, 80);
  }
  const parts: string[] = [];
  for (const [k, v] of Object.entries(parsed)) {
    if (typeof v === "string" && v.length > 0) parts.push(`${k}=${v}`);
  }
  return parts.join(" · ");
}

// fmtJSON reformats a JSON blob for the expanded tool panel.
export function fmtJSON(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

export function messageOf(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export type ViewState =
  | { phase: "loading" }
  | {
      phase: "ready";
      sessions: import("../host.js").ChatSession[];
      selected: string | null;
    }
  | { phase: "error"; message: string };

/**
 * Convert a stored host message to a display turn without starting a stream.
 * Zero token counts in stored messages are treated as unspecified. To display
 * an explicit zero, set the corresponding count on the turn yourself.
 */
export function turnFromMessage(m: import("../host.js").ChatMessage): Turn {
  return {
    id: m.id,
    role: m.role as MessageRole,
    content: m.content,
    model: m.model || undefined,
    tokensIn: Number(m.tokenCountIn) || undefined,
    tokensOut: Number(m.tokenCountOut) || undefined,
    attachments:
      m.attachments && m.attachments.length > 0
        ? m.attachments.map(attachmentFromProto)
        : undefined,
    tools:
      m.toolEvents && m.toolEvents.length > 0
        ? m.toolEvents.map((e) => ({
            id: e.toolCallId,
            name: e.name,
            argsJson: e.argsJson,
            state: e.isError ? ("error" as const) : ("done" as const),
            content: e.resultContent,
          }))
        : undefined,
  };
}

function attachmentFromProto(a: {
  mimeType: string;
  filename: string;
  size: bigint;
  data: Uint8Array;
}): ClientAttachment {
  const out: ClientAttachment = {
    mimeType: a.mimeType,
    filename: a.filename,
    size: Number(a.size),
    data: a.data,
  };
  if (out.mimeType.startsWith("image/") && a.data.byteLength > 0) {
    out.url = bytesToDataURL(a.data, out.mimeType);
  }
  return out;
}

// bytesToDataURL builds a data: URL from raw bytes. Data URLs sidestep
// Blob lifetime and object-URL revocation entirely, and our attachment
// caps keep the resulting string from growing pathologically.
function bytesToDataURL(data: Uint8Array, mime: string): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
}
