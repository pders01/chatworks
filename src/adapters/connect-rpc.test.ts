import { describe, expect, test } from "bun:test";
import { createRouterTransport } from "@connectrpc/connect";
import { AuthService } from "../gen/gitchat/v1/auth_pb.js";
import { ChatService } from "../gen/gitchat/v1/chat_pb.js";
import { RepoService } from "../gen/gitchat/v1/repo_pb.js";
import { createConnectRpcHosts } from "./connect-rpc.js";

describe("Connect-RPC host adapter", () => {
  test("exposes configuration and authentication only on explicit application calls", async () => {
    const calls: string[] = [];
    const transport = createRouterTransport((router) => {
      router.service(RepoService, {
        getConfig() {
          calls.push("getConfig");
          return { entries: [{ key: "model", value: "garden" }] };
        },
      });
      router.service(AuthService, {
        whoami() {
          calls.push("whoami");
          return { principal: "gardener" };
        },
        async *watchPairing({ sid }) {
          calls.push("watchPairing:" + sid);
          yield { kind: { case: "expired", value: { reason: "timeout" } } };
        },
      });
    });
    const { llmConfigHost, authHost } = createConnectRpcHosts({ transport });
    expect(calls).toEqual([]);
    const { entries } = await llmConfigHost.getConfig({});
    expect(entries[0]?.value).toBe("garden");
    expect((await authHost.whoami({})).principal).toBe("gardener");
    const reasons: string[] = [];
    for await (const { kind } of authHost.watchPairing({ sid: "demo" })) {
      if (kind.case === "expired") reasons.push(kind.value.reason);
    }
    expect(reasons).toEqual(["timeout"]);
    expect(calls).toEqual(["getConfig", "whoami", "watchPairing:demo"]);
  });

  test("requests an activity summary only when the application asks for one", async () => {
    const requests: string[] = [];
    const transport = createRouterTransport((router) => {
      router.service(ChatService, {
        listSessions: () => ({ sessions: [] }),
        summarizeActivity({ repoId }) {
          requests.push(repoId);
          return { summary: "Planted seeds", suggestions: ["Check moisture"] };
        },
      });
    });
    const { chatHost } = createConnectRpcHosts({ transport });
    await chatHost.listSessions({ repoId: "garden" });
    expect(requests).toEqual([]);

    const { summary, suggestions } = await chatHost.summarizeActivity({ repoId: "garden" });
    expect(requests).toEqual(["garden"]);
    expect(summary).toBe("Planted seeds");
    expect(suggestions).toEqual(["Check moisture"]);
  });

  test("keeps repository discovery and diff metadata on the adapter's file client", async () => {
    const transport = createRouterTransport((router) => {
      router.service(RepoService, {
        listRepos: () => ({ repos: [{ id: "demo", label: "Garden" }] }),
        listTree: ({ ref, path }) => ({
          refResolved: ref,
          entries: [{ name: path + "/notes.md" }],
        }),
        getDiff: ({ fromRef, toRef, path, filesOnly }) => ({
          fromCommit: fromRef,
          toCommit: toRef,
          unifiedDiff: filesOnly ? "" : "patch",
          files: [{ path, status: "M" }],
        }),
      });
    });
    const { repoHost } = createConnectRpcHosts({ transport });
    const { repos } = await repoHost.listRepos({});
    expect(repos[0]?.id).toBe("demo");
    const tree = await repoHost.listTree({ repoId: "demo", ref: "snapshot", path: "garden" });
    expect(tree.refResolved).toBe("snapshot");
    expect(tree.entries[0]?.name).toBe("garden/notes.md");
    const diff = await repoHost.getDiff({
      repoId: "demo",
      fromRef: "base",
      toRef: "head",
      path: "notes.md",
      filesOnly: true,
    });
    expect(diff.unifiedDiff).toBe("");
    expect(diff.fromCommit).toBe("base");
    expect(diff.toCommit).toBe("head");
    expect(diff.files[0]?.path).toBe("notes.md");
  });

  test("keeps qualified selectors separate from branch and tag labels", async () => {
    const transport = createRouterTransport((router) => {
      router.service(RepoService, {
        listBranches: () => ({
          branches: [{ name: "main", fullRef: "refs/heads/main" }],
          tags: [{ name: "main", fullRef: "refs/tags/main" }],
        }),
      });
    });
    const { repoHost } = createConnectRpcHosts({ transport });
    const refs = await repoHost.listBranches({ repoId: "demo" });
    expect(refs.branches[0]?.fullRef).toBe("refs/heads/main");
    expect(refs.tags[0]?.fullRef).toBe("refs/tags/main");
  });

  test("maps commit path filters and pagination metadata", async () => {
    let received:
      | { repoId: string; ref: string; limit: number; offset: number; path: string }
      | undefined;
    const transport = createRouterTransport((router) => {
      router.service(RepoService, {
        listCommits(request) {
          received = request;
          return { commits: [], hasMore: true };
        },
      });
    });
    const { repoHost } = createConnectRpcHosts({ transport });

    const response = await repoHost.listCommits({
      repoId: "chatworks",
      ref: "main",
      path: "src/host.ts",
      limit: 20,
      offset: 40,
      branch: "legacy-ignored",
    });

    expect(received).toMatchObject({
      repoId: "chatworks",
      ref: "main",
      path: "src/host.ts",
      limit: 20,
      offset: 40,
    });
    expect(received).not.toHaveProperty("branch");
    expect(response).toEqual({ commits: [], hasMore: true });
  });

  test("normalizes blame lines independently of protobuf shapes", async () => {
    let received: { repoId: string; ref: string; path: string } | undefined;
    const fullSha = "0123456789abcdef0123456789abcdef01234567";
    const transport = createRouterTransport((router) => {
      router.service(RepoService, {
        getBlame(request) {
          received = request;
          return {
            lines: [
              {
                text: "first line",
                authorName: "Ada",
                authorEmail: "ada@example.test",
                date: 1_700_000_000n,
                commitSha: "abc1234",
                commitMessage: "Initial version",
              },
              {
                text: "second line",
                authorName: "Grace",
                authorEmail: "grace@example.test",
                date: 1_700_000_100n,
                commitSha: fullSha,
                commitMessage: "Refine version",
              },
            ],
          };
        },
      });
    });
    const { repoHost } = createConnectRpcHosts({ transport });

    const response = await repoHost.getBlame({
      repoId: "chatworks",
      ref: "main",
      path: "src/host.ts",
    });

    expect(received).toMatchObject({ repoId: "chatworks", ref: "main", path: "src/host.ts" });
    expect(response).toEqual({
      lines: [
        {
          lineNumber: 1,
          text: "first line",
          authorName: "Ada",
          authorEmail: "ada@example.test",
          authorTime: 1_700_000_000n,
          sha: undefined,
          shortSha: "abc1234",
          message: "Initial version",
        },
        {
          lineNumber: 2,
          text: "second line",
          authorName: "Grace",
          authorEmail: "grace@example.test",
          authorTime: 1_700_000_100n,
          sha: fullSha,
          shortSha: "0123456",
          message: "Refine version",
        },
      ],
    });
  });
});
