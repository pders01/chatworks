import { MessageRole, type Turn } from "../../lib/chat-types.js";

/** Keep the transcript and its Markdown export consistent, including unknown wire roles. */
export function speakerName(role: MessageRole): string {
  switch (role) {
    case MessageRole.USER:
      return "You";
    case MessageRole.ASSISTANT:
      return "Assistant";
    case MessageRole.SYSTEM:
      return "System";
    default:
      return "Unspecified";
  }
}

/** Failed local replies can be retried before the host assigns permanent IDs. */
export function retryableReply(turns: readonly Turn[]): Turn | undefined {
  const reply = turns.at(-1);
  return reply?.role === MessageRole.ASSISTANT &&
    reply.error &&
    !reply.streaming &&
    turns.at(-2)?.role === MessageRole.USER
    ? reply
    : undefined;
}
