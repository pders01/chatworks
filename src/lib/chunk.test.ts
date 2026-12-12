import { describe, expect, test } from "bun:test";
import { applyMessageChunk, chunk, type TurnPair } from "./chunk.js";
import { MessageRole } from "./chat-types.js";

const initial: TurnPair = {
  user: { id: "local-u", role: MessageRole.USER, content: "Plan" },
  assistant: { id: "local-a", role: MessageRole.ASSISTANT, content: "", streaming: true },
};
const done = {
  sessionId: "s",
  userMessageId: "u",
  assistantMessageId: "a",
  tokenCountIn: 3,
  tokenCountOut: 7,
  model: "garden",
  error: "",
};

test("stream updates replace only changed turns and preserve disclosure state", () => {
  const start = applyMessageChunk(
    initial,
    chunk.started({ sessionId: "s", userMessageId: "u", warnings: ["one"] }),
  );
  expect(start.user.warnings).toEqual(["one"]);
  expect(start.assistant).toBe(initial.assistant);
  const thought = applyMessageChunk(start, chunk.thinking("why"));
  const open = applyMessageChunk(
    { ...thought, assistant: { ...thought.assistant, thinkingExpanded: true } },
    chunk.toolCall({ id: "tool", name: "list", argsJson: "{}" }),
  );
  const result = applyMessageChunk(
    open,
    chunk.toolResult({ id: "tool", content: "beds", isError: false }),
  );
  expect(open.assistant.tools?.[0].state).toBe("running");
  const partial = applyMessageChunk(result, chunk.token("Hello"));
  const more = applyMessageChunk(partial, chunk.token("!"));
  const complete = applyMessageChunk(more, chunk.done(done));
  expect(complete.assistant).toMatchObject({
    id: "a",
    streaming: false,
    content: "Hello!",
    tokensIn: 3,
    tokensOut: 7,
    thinkingExpanded: true,
    thinking: "why",
  });
  expect(complete.assistant.tools?.[0]).toMatchObject({ state: "done", content: "beds" });
  expect(complete.user).toBe(start.user);
  expect(initial.user.id).toBe("local-u");
  expect(partial.assistant.content).toBe("Hello");
  expect(more.assistant.streaming).toBe(true);
});

test("unknown chunks and unmatched results are inert; terminal errors preserve partial output", () => {
  expect(applyMessageChunk(initial, { kind: { case: undefined } })).toBe(initial);
  expect(
    applyMessageChunk(initial, chunk.toolResult({ id: "missing", content: "", isError: true })),
  ).toBe(initial);
  const failed = chunk.done({ ...done, error: "Stopped", assistantMessageId: "" });
  expect(applyMessageChunk(initial, failed).assistant).toMatchObject({
    id: "local-a",
    error: "Stopped",
    content: "⚠ Stopped",
  });
  const partial = applyMessageChunk(initial, chunk.token("partial"));
  expect(applyMessageChunk(partial, failed).assistant.content).toBe("partial");
  const cached = applyMessageChunk(
    initial,
    chunk.cardHit({
      cardId: "example",
      answerMd: "**hello**",
      model: "garden",
      hitCount: 1,
      createdCommit: "",
    }),
  );
  expect(cached.assistant).toMatchObject({
    streaming: false,
    content: "**hello**",
    model: "garden · cached",
  });
  expect(cached.assistant.html).toBeUndefined();
});

describe("chunk helpers", () => {
  test("token wraps a string into a token-case chunk", () => {
    const c = chunk.token("hello");
    expect(c.kind.case).toBe("token");
    if (c.kind.case === "token") expect(c.kind.value).toBe("hello");
  });

  test("started wraps a Started value", () => {
    const c = chunk.started({
      userMessageId: "u1",
      sessionId: "s1",
      warnings: [],
    });
    expect(c.kind.case).toBe("started");
    if (c.kind.case === "started") expect(c.kind.value.userMessageId).toBe("u1");
  });

  test("done wraps a Done value", () => {
    const c = chunk.done({
      sessionId: "s1",
      userMessageId: "u1",
      assistantMessageId: "a1",
      tokenCountIn: 4,
      tokenCountOut: 7,
      model: "echo",
      error: "",
    });
    expect(c.kind.case).toBe("done");
    if (c.kind.case === "done") expect(c.kind.value.tokenCountIn).toBe(4);
  });

  test("thinking takes a raw string like token", () => {
    const c = chunk.thinking("reflecting...");
    expect(c.kind.case).toBe("thinking");
  });
});
