/**
 * Connect chat and repository hosts to git-chat. Configuration and authentication
 * are application services, not contexts consumed by Chatworks components.
 *
 * @module adapters/connect-rpc
 */

import { createClient, type Transport } from "@connectrpc/connect";
import { createConnectTransport } from "@connectrpc/connect-web";
import { AuthService } from "../gen/gitchat/v1/auth_pb.js";
import { RepoService } from "../gen/gitchat/v1/repo_pb.js";
import { ChatService } from "../gen/gitchat/v1/chat_pb.js";
import type { ChatHost, RepoHost } from "../host.js";

export interface ConfigEntry {
  key: string;
  value: string;
  defaultValue: string;
  description: string;
  group: string;
  secret: boolean;
}

export interface LLMProfile {
  id: string;
  name: string;
  backend: string;
  baseUrl: string;
  model: string;
  apiKey: string;
  temperature: string;
  maxTokens: string;
  systemPrompt: string;
}

export interface CatalogModel {
  id: string;
  name: string;
  contextWindow: bigint;
  costPer1mIn: number;
  costPer1mOut: number;
  canReason: boolean;
  supportsImages: boolean;
  defaultMaxTokens: bigint;
  sources: string[];
  quotes: PricingQuote[];
}

export interface PricingQuote {
  source: string;
  costPer1mIn: number;
  costPer1mOut: number;
}

export interface CatalogProvider {
  id: string;
  name: string;
  type: string;
  defaultBaseUrl: string;
  defaultModelId: string;
  models: CatalogModel[];
}

export interface LocalEndpoint {
  url: string;
  name: string;
  models: string[];
}

/** Application-only configuration, profiles and model discovery. No component consumes this host. */
export interface LlmConfigHost {
  getConfig(req: Record<string, never>): Promise<{ entries: ConfigEntry[] }>;
  updateConfig(req: { key: string; value: string }): Promise<unknown>;
  listProfiles(req: Record<string, never>): Promise<{
    profiles: LLMProfile[];
    activeProfileId: string;
  }>;
  saveProfile(req: { profile: LLMProfile }): Promise<{ id: string }>;
  deleteProfile(req: { id: string }): Promise<unknown>;
  activateProfile(req: { id: string }): Promise<unknown>;
  getProviderCatalog(req: Record<string, never>): Promise<{ providers: CatalogProvider[] }>;
  refreshProviderCatalog(req: Record<string, never>): Promise<{ providers: CatalogProvider[] }>;
  discoverLocalEndpoints(req: Record<string, never>): Promise<{ endpoints: LocalEndpoint[] }>;
  discoverModels(req: { baseUrl: string; apiKey: string }): Promise<{
    modelIds: string[];
    providerName: string;
    error: string;
  }>;
}

export interface PairedEvent {
  claimToken: string;
  principal: string;
}

export interface ExpiredEvent {
  reason: string;
}

export interface WatchPairingResponse {
  kind:
    | { case: "paired"; value: PairedEvent }
    | { case: "expired"; value: ExpiredEvent }
    | { case: undefined; value?: undefined };
}

/** Authentication operations for host-owned sign-in and pairing views. */
export interface AuthHost {
  whoami(req: Record<string, never>): Promise<{ principal: string; mode: number }>;
  logout(req: Record<string, never>): Promise<unknown>;
  localClaim(req: { token: string }): Promise<{ principal: string }>;
  startPairing(req: Record<string, never>): Promise<{
    sid: string;
    code: string;
    expiresAt: bigint;
  }>;
  watchPairing(req: { sid: string }): AsyncIterable<WatchPairingResponse>;
  claim(req: { sid: string; claimToken: string }): Promise<{ principal: string }>;
}

export interface CreateConnectRpcHostsOptions {
  /** Base URL for the Connect transport. Defaults to "/" (same origin). */
  baseUrl?: string;
  /** Override the transport directly — escape hatch for tests or
   *  consumers who want their own interceptors. */
  transport?: Transport;
}

export interface ConnectRpcHosts {
  repoHost: RepoHost;
  chatHost: ChatHost & Required<Pick<ChatHost, "summarizeActivity">>;
  /** For application settings and discovery. Do not provide to Chatworks components. */
  llmConfigHost: LlmConfigHost;
  /** For application sign-in and pairing. */
  authHost: AuthHost;
}

const fullGitObjectId = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/i;

/**
 * Build the default Connect-RPC-backed hosts. With no options, hits
 * same-origin endpoints with cookies included. `credentials: "include"`
 * is essential: without it the browser drops the session cookie on
 * Connect calls, and every Whoami after Claim would return empty.
 */
export function createConnectRpcHosts(opts: CreateConnectRpcHostsOptions = {}): ConnectRpcHosts {
  const transport =
    opts.transport ??
    createConnectTransport({
      baseUrl: opts.baseUrl ?? "/",
      useBinaryFormat: false,
      fetch: ((input: RequestInfo | URL, init?: RequestInit) =>
        fetch(input, { ...init, credentials: "include" })) as typeof fetch,
    });

  const authClient = createClient(AuthService, transport);
  const repoClient = createClient(RepoService, transport);
  const chatClient = createClient(ChatService, transport);

  // Keep generated clients behind explicit Host implementations. This
  // makes the adapter the single place that knows which RPC service owns
  // each host operation, while `satisfies` catches contract drift without
  // exposing generated client types to consumers.
  const repoHost = {
    listRepos: (req) => repoClient.listRepos(req),
    listBranches: (req) => repoClient.listBranches(req),
    listCommits: async ({ repoId, ref, limit, offset, path }) => {
      const response = await repoClient.listCommits({ repoId, ref, limit, offset, path });
      return { commits: response.commits, hasMore: response.hasMore };
    },
    listTree: (req) => repoClient.listTree(req),
    getBlame: async ({ repoId, ref, path }) => {
      const response = await repoClient.getBlame({ repoId, ref, path });
      return {
        lines: response.lines.map((line, index) => ({
          lineNumber: index + 1,
          text: line.text,
          authorName: line.authorName,
          authorEmail: line.authorEmail,
          authorTime: line.date,
          sha: fullGitObjectId.test(line.commitSha) ? line.commitSha : undefined,
          shortSha: line.commitSha.slice(0, 7),
          message: line.commitMessage,
        })),
      };
    },
    getDiff: (req) => repoClient.getDiff(req),
  } satisfies RepoHost;

  const chatHost = {
    listSessions: (req) => chatClient.listSessions(req),
    getSession: async (req) => {
      const response = await chatClient.getSession(req);
      return { session: response.session, messages: response.messages };
    },
    sendMessage: (req, opts) => chatClient.sendMessage(req, opts),
    renameSession: (req) => chatClient.renameSession(req),
    deleteSession: (req) => chatClient.deleteSession(req),
    pinSession: (req) => chatClient.pinSession(req),
    summarizeActivity: (req) => chatClient.summarizeActivity(req),
  } satisfies ChatHost;

  // The current wire contract serves LLM configuration through RepoService.
  const llmConfigHost = {
    getConfig: (req) => repoClient.getConfig(req),
    updateConfig: (req) => repoClient.updateConfig(req),
    listProfiles: (req) => repoClient.listProfiles(req),
    saveProfile: (req) => repoClient.saveProfile(req),
    deleteProfile: (req) => repoClient.deleteProfile(req),
    activateProfile: (req) => repoClient.activateProfile(req),
    getProviderCatalog: (req) => repoClient.getProviderCatalog(req),
    refreshProviderCatalog: (req) => repoClient.refreshProviderCatalog(req),
    discoverLocalEndpoints: (req) => repoClient.discoverLocalEndpoints(req),
    discoverModels: (req) => repoClient.discoverModels(req),
  } satisfies LlmConfigHost;

  const authHost = {
    whoami: (req) => authClient.whoami(req),
    logout: (req) => authClient.logout(req),
    localClaim: (req) => authClient.localClaim(req),
    startPairing: (req) => authClient.startPairing(req),
    watchPairing: (req) => authClient.watchPairing(req),
    claim: (req) => authClient.claim(req),
  } satisfies AuthHost;

  return { repoHost, chatHost, llmConfigHost, authHost };
}
