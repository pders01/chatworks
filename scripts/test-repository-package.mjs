#!/usr/bin/env node
import assert from "node:assert/strict";
import { cp, mkdir, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { realpathSync } from "node:fs";

import { consumerDocumentation, createPackedConsumer, readArtifactSet } from "./lib/artifacts.mjs";

const args = process.argv.slice(2);
if (args.length !== 1 || args[0].startsWith("-")) {
  console.error(
    "Usage: npm run test:package -- /absolute/path/to/repokit-tarballs\nAll six matching npm tarballs are required. No source checkout or default location is consulted.",
  );
  process.exit(args.length === 1 && args[0] === "--help" ? 0 : 1);
}
const root = fileURLToPath(new URL("../", import.meta.url));
const artifactDirectory = resolve(args[0]);
// Refuse incomplete/invalid inputs before rebuilding. Only artifact bytes are
// consulted, never tooling or source from a different checkout.
await readArtifactSet(artifactDirectory);
await rm(join(root, "dist"), { recursive: true, force: true });
const compile = spawnSync(
  process.execPath,
  [join(root, "node_modules/typescript/bin/tsc"), "-p", "tsconfig.build.json"],
  {
    cwd: root,
    encoding: "utf8",
    timeout: 120_000,
    maxBuffer: 8 * 1024 * 1024,
  },
);
if (compile.error) throw compile.error;
assert.equal(compile.status, 0, compile.stderr || compile.stdout);
const consumer = await createPackedConsumer(artifactDirectory, root, {
  // Third-party installed declarations are fixtures, not maintained-package links.
  fixtures: ["@happy-dom/global-registrator", "lit-html"],
});
try {
  const library = join(consumer.directory, "node_modules/@jpahd/chatworks");
  assert.deepEqual((await readdir(join(library, "docs"))).sort(), [...consumerDocumentation]);
  // Compile complete API examples from the actual packed docs, never source aliases.
  let exampleCount = 0;
  for (const file of [
    "README.md",
    "docs/commits-reader.md",
    "docs/host-contract.md",
    "docs/source-annotations.md",
    "docs/repository-ui.md",
  ]) {
    const source = await readFile(join(library, file), "utf8");
    for (const [, code] of source.matchAll(/^```ts\n([\s\S]*?)^```/gm)) {
      await writeFile(join(consumer.directory, `docs-example-${exampleCount++}.ts`), code);
    }
  }
  assert.equal(exampleCount, 8, "Missing complete consumer API examples");
  const workbench = await readFile(join(library, "docs/workbench.md"), "utf8");
  const workbenchExamples = [...workbench.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map(
    (match) => match[1],
  );
  const workbenchControls = ["workbench-switcher", "command-palette", "workbench-view"];
  assert.equal(workbenchExamples.length, workbenchControls.length + 1);
  for (const [index, entry] of [...workbenchControls, "workbench"].entries())
    await writeFile(join(consumer.directory, `docs-example-${entry}.ts`), workbenchExamples[index]);
  // The second snippet updates the element created by the first. Compile them
  // together in the consumer, where only the packed public entries are visible.
  const tutorial = await readFile(join(root, "docs/site/src/content/docs/index.md"), "utf8");
  const snippets = [...tutorial.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((match) => match[1]);
  assert.equal(snippets.length, 2, "Missing chat turn tutorial steps");
  await writeFile(join(consumer.directory, "docs-example-turn.ts"), snippets.join("\n"));
  const compose = await readFile(join(root, "docs/site/src/content/docs/compose.md"), "utf8");
  const steps = [...compose.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((match) => match[1]);
  assert.equal(steps.length, 5, "Missing message input or composer examples");
  await writeFile(join(consumer.directory, "docs-example-input.ts"), steps.slice(0, 2).join("\n"));
  await writeFile(join(consumer.directory, "docs-example-composer.ts"), steps[2]);
  await writeFile(join(consumer.directory, "docs-example-paths.ts"), steps[3]);
  await writeFile(join(consumer.directory, "docs-example-commands.ts"), steps[4]);
  const conversations = await readFile(
    join(root, "docs/site/src/content/docs/conversations.md"),
    "utf8",
  );
  const browsing = [...conversations.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((match) => match[1]);
  assert.equal(browsing.length, 8, "Missing conversation examples");
  const [sidebar, rename, threads, exchange, transcript, usage, stream, drafts] = browsing;
  await writeFile(
    join(consumer.directory, "docs-example-sessions.ts"),
    [sidebar, rename].join("\n"),
  );
  await writeFile(
    join(consumer.directory, "docs-example-threads.ts"),
    [sidebar, threads].join("\n"),
  );
  await writeFile(join(consumer.directory, "docs-example-exchange.ts"), exchange);
  await writeFile(join(consumer.directory, "docs-example-transcript.ts"), transcript);
  await writeFile(
    join(consumer.directory, "docs-example-usage.ts"),
    [transcript, usage].join("\n"),
  );
  await writeFile(join(consumer.directory, "docs-example-stream.ts"), stream);
  await writeFile(
    join(consumer.directory, "docs-example-conversations.ts"),
    [sidebar, rename, transcript, drafts].join("\n"),
  );
  const choices = await readFile(join(root, "docs/site/src/content/docs/components.md"), "utf8");
  const examples = [...choices.matchAll(/^```ts\n([\s\S]*?)^```/gm)].map((match) => match[1]);
  for (const entry of [
    "catalog",
    "layout-preferences",
    "commit-list",
    "annotation-card",
    "annotation-provenance",
  ]) {
    const example = examples.find((code) => code.includes(`"@jpahd/chatworks/${entry}"`));
    assert(example, `Missing ${entry} example`);
    await writeFile(join(consumer.directory, `docs-example-${entry}.ts`), example);
  }
  const main = `
import { layoutGraph as barrelGraph, type GraphLayout } from '@jpahd/chatworks';
import { CwAttachment } from '@jpahd/chatworks/attachment';
import { CwChatTurn } from '@jpahd/chatworks/chat-turn';
import { CwThinkingDisclosure } from '@jpahd/chatworks/thinking-disclosure';
import { CwToolEvent } from '@jpahd/chatworks/tool-event';
import { WorkbenchRegistry } from '@jpahd/chatworks/workbench';
import { MessageRole, type Turn } from '@jpahd/chatworks/chat-types';
import { layoutGraph } from '@jpahd/chatworks/commit-graph';
import type { ChatHost, RepoHost } from '@jpahd/chatworks/host';
import { SourceAnnotationPanel } from '@jpahd/chatworks/source-annotations';
import { PortableCommitsReader } from '@jpahd/chatworks/commits-reader';
import * as repositoryUI from '@jpahd/chatworks/repository-ui';
import type { AnnotationClient } from '@jpahd/source-annotations/contracts';
import { RepoService as legacy } from '@jpahd/chatworks/proto/repo';
import { RepoService } from '@jpahd/git-chat-protocol/repo';
import { createConnectRpcHosts, type ConnectRpcHosts, type ConnectRepoHost } from '@jpahd/chatworks/adapters/connect-rpc';
export type {
  ConnectChatHost, Repo, Branch, CommitEntry, BlameLine, ChangedFile,
  AuthHost, PairedEvent, ExpiredEvent, WatchPairingResponse, LlmConfigHost,
  ConfigEntry, LLMProfile, CatalogProvider, CatalogModel, PricingQuote, LocalEndpoint
} from '@jpahd/chatworks/adapters/connect-rpc';
const adapter: ConnectRpcHosts = createConnectRpcHosts();
const host: ChatHost = adapter.chatHost;
async function summarize(): Promise<{summary: string; suggestions: string[]}> {
 return adapter.chatHost.summarizeActivity({repoId:'packed'});
}
const files: RepoHost = adapter.repoHost;
async function inspect(host: ConnectRepoHost = adapter.repoHost) {
 const page = await host.listCommits({repoId:'packed',path:'source.ts',limit:25,offset:0});
 const { lines } = await host.getBlame({repoId:'packed',path:'source.ts'});
 return { hasMore: page.hasMore, attributed: lines.every(line=>line.lineNumber>0 && !!line.shortSha) };
}
const graph: GraphLayout=layoutGraph([{sha:'child',parentShas:['parent']},{sha:'parent'}]);
const turn: Turn={id:'packed',role:MessageRole.ASSISTANT,content:'Packed consumer'};
const chat=new CwChatTurn(); chat.turn=turn;
document.body.append(new CwAttachment(),chat,new CwThinkingDisclosure(),new CwToolEvent(),new SourceAnnotationPanel(),new PortableCommitsReader());
if(legacy!==RepoService) throw new Error('Wire compatibility reexport is not canonical');
void new WorkbenchRegistry(); void graph; void barrelGraph; void inspect; void repositoryUI;
void (undefined as AnnotationClient|undefined);
`;
  await writeFile(join(consumer.directory, "main.ts"), main);
  await writeFile(
    join(consumer.directory, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        target: "ES2022",
        module: "ESNext",
        moduleResolution: "bundler",
        lib: ["ES2022", "DOM", "DOM.Iterable"],
        strict: true,
        skipLibCheck: false,
        noEmit: true,
        types: [],
        experimentalDecorators: true,
        useDefineForClassFields: false,
      },
      include: ["main.ts", "docs-example-*.ts"],
    }),
  );
  consumer.run(process.execPath, [
    join(root, "node_modules/typescript/bin/tsc"),
    "-p",
    "tsconfig.json",
  ]);
  console.log(
    "Packed guide allowlist, eight guide examples, chat turn, message input and composer tutorials passed",
  );
  const fixtureRequire = createRequire(join(consumer.directory, "package.json"));
  const libraryRequire = createRequire(
    join(consumer.directory, "node_modules/@jpahd/chatworks/package.json"),
  );
  assert.equal(
    realpathSync(fixtureRequire.resolve("lit")),
    realpathSync(libraryRequire.resolve("lit")),
    "Duplicate Lit dependency",
  );
  const litRequire = createRequire(fixtureRequire.resolve("lit"));
  const contextRequire = createRequire(fixtureRequire.resolve("@lit/context"));
  assert.equal(
    realpathSync(litRequire.resolve("@lit/reactive-element")),
    realpathSync(contextRequire.resolve("@lit/reactive-element")),
    "Duplicate reactive-element dependency",
  );
  await writeFile(
    join(consumer.directory, "runtime.mjs"),
    `
import assert from 'node:assert/strict';
import { GlobalRegistrator } from '@happy-dom/global-registrator';
GlobalRegistrator.register();
const registrations = [];
const define = customElements.define.bind(customElements);
customElements.define = (name, ...args) => {
  registrations.push(name);
  return define(name, ...args);
};
const { CwMessageInput } = await import('@jpahd/chatworks/message-input');
assert.equal(customElements.get('cw-message-input'), CwMessageInput);
assert.deepEqual(registrations.splice(0), ['cw-message-input']);
const { CwLayoutPreferences } = await import('@jpahd/chatworks/layout-preferences');
assert.equal(customElements.get('cw-layout-preferences'), CwLayoutPreferences);
assert.deepEqual(registrations.splice(0), ['cw-layout-preferences']);
const catalog = await import('@jpahd/chatworks/catalog');
for (const name of ['findModelPricing', 'estimateTokensFromChars', 'estimateCostUsd',
                    'buildAvailabilityContext', 'isProviderAvailable', 'isLocalhostURL'])
  assert(!(name in catalog), name);
const chatTypes = await import('@jpahd/chatworks/chat-types');
assert(!('estimateCost' in chatTypes));
await import('@jpahd/chatworks/attachments');
await import('@jpahd/chatworks/clipboard');
await import('@jpahd/chatworks/workbench');
assert.deepEqual(registrations, []);
for(const control of ${JSON.stringify(workbenchControls)}) {
  await import('@jpahd/chatworks/'+control);
  assert.deepEqual(registrations.splice(0),['cw-'+control]);
}
await import('@jpahd/chatworks/chat-turn');
assert.deepEqual([...registrations].sort(), ['cw-attachment','cw-chat-turn','cw-thinking-disclosure','cw-tool-event']);
const { GcCombobox } = await import('@jpahd/chatworks/combobox');
assert.equal(customElements.get('cw-combobox'), GcCombobox);
assert.deepEqual(registrations.slice(4), ['cw-combobox']);
const root = await import('@jpahd/chatworks');
assert(!('createConnectRpcHosts' in root));
const host = await import('@jpahd/chatworks/host');
for (const name of ['chatHostContext', 'repoHostContext']) {
  assert(name in host);
  assert.equal(root[name], host[name]);
}
for (const name of ['llmConfigHostContext', 'authHostContext']) {
  assert(!(name in root) && !(name in host), name);
}
const adapter = await import('@jpahd/chatworks/adapters/connect-rpc');
assert.equal(typeof adapter.createConnectRpcHosts, 'function');
assert.equal(customElements.get('cw-connection-wizard'), undefined);
await assert.rejects(import('@jpahd/chatworks/connection-wizard'), {code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert(!('settings' in root));
for (const name of ['readFocus', 'writeFocus', 'cycleFocus', 'focusButtonLabel', 'focusGlyph', 'focusNextLabel'])
  assert(!(name in root), name);
await assert.rejects(import('@jpahd/chatworks/focus'), {code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
await assert.rejects(import('@jpahd/chatworks/settings'), {code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert(customElements.get('cw-toast'));
for (const tag of ['cw-annotation-card','cw-annotation-provenance','cw-commit-list','source-annotation-panel', 'portable-commits-reader', 'cw-file-tabs', 'cw-file-picker', 'cw-source-preview', 'cw-repository-tree']) {
  assert.equal(customElements.get(tag), undefined, tag);
}
registrations.length=0;
const {CwCommitList}=await import('@jpahd/chatworks/commit-list');
assert.equal(customElements.get('cw-commit-list'),CwCommitList);
assert.deepEqual(registrations.splice(0),['cw-commit-list']);
const {CwAnnotationProvenance}=await import('@jpahd/chatworks/annotation-provenance');
assert.equal(customElements.get('cw-annotation-provenance'),CwAnnotationProvenance);
assert.deepEqual(registrations.splice(0),['cw-annotation-provenance']);
const {CwAnnotationCard}=await import('@jpahd/chatworks/annotation-card');
assert.equal(customElements.get('cw-annotation-card'),CwAnnotationCard);
assert.deepEqual(registrations.splice(0),['cw-annotation-card']);
const {SourceAnnotationPanel}=await import('@jpahd/chatworks/source-annotations');
const {PortableCommitsReader}=await import('@jpahd/chatworks/commits-reader');
assert.deepEqual(registrations.splice(0),['source-annotation-panel','portable-commits-reader']);
const parts = {};
for(const name of ['file-tab-drag-controller','source-preview-controller','file-picker','file-tabs','repository-tree','source-preview']){
  Object.assign(parts,await import('@jpahd/chatworks/'+name));
  assert.deepEqual(registrations.splice(0),name.endsWith('-controller')?[]:['cw-'+name]);
}
const repositoryUI=await import('@jpahd/chatworks/repository-ui');
assert.deepEqual(registrations,[]);
assert.deepEqual({...repositoryUI},parts);
const legacy=await import('@jpahd/chatworks/proto/repo');
const canonical=await import('@jpahd/git-chat-protocol/repo');
assert.equal(legacy.RepoService,canonical.RepoService);
assert.equal(customElements.get('source-annotation-panel'),SourceAnnotationPanel);
assert.equal(customElements.get('portable-commits-reader'),PortableCommitsReader);
for(const tag of ['cw-attachment','cw-chat-turn','cw-thinking-disclosure','cw-tool-event','cw-message-list','cw-chat-view']) assert(customElements.get(tag),tag);
for(const tag of ['cw-file-tabs','cw-file-picker','cw-source-preview','cw-repository-tree']) assert(customElements.get(tag),tag);
assert.equal(customElements.get('cw-chat-dashboard'), undefined);
assert.equal(customElements.get('cw-settings-panel'), undefined);
await assert.rejects(import('@jpahd/chatworks/settings-panel'), {code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
assert(Object.keys(repositoryUI).length);
console.log('Packed registrations and legacy descriptor identity passed (DOM shim; not browser behavior proof)');
`,
  );
  console.log(consumer.run(process.execPath, ["runtime.mjs"]).trim());
  const { build } = await import("vite");
  async function browserModules(entry, directory = consumer.directory) {
    const modules = new Set();
    await build({
      configFile: false,
      envDir: false,
      root: directory,
      logLevel: "error",
      build: {
        write: false,
        minify: false,
        rollupOptions: { input: join(directory, entry) },
      },
      plugins: [
        {
          name: "packed-browser-boundaries",
          moduleParsed(info) {
            modules.add(info.id);
          },
        },
      ],
    });
    return modules;
  }
  // Inspect the graph before tree shaking: importing just the field should
  // evaluate no other feature, provider, host context or service.
  const inputModules = await browserModules("docs-example-input.ts");
  const allowed = new Set(
    ["components/chat/message-input.js", "components/chat/message-field.js", "styles.js"].map(
      (path) => join(library, "dist", path),
    ),
  );
  for (const id of inputModules) {
    if (id.startsWith(library + sep))
      assert(allowed.has(id), `Unexpected message input dependency: ${id}`);
    assert(
      !/node_modules\/(?:@lit\/context\/|@connectrpc\/|@bufbuild\/|@jpahd\/(?!chatworks\/))/.test(
        id,
      ),
      `Unexpected message input peer: ${id}`,
    );
  }
  assert(inputModules.has(join(library, "dist/components/chat/message-input.js")));
  for (const entry of workbenchControls) {
    const graph = await browserModules(`docs-example-${entry}.ts`);
    const local = [...graph].filter((id) => id.startsWith(library + sep));
    assert(local.includes(join(library, "dist/components/workbench", entry + ".js")));
    for (const id of local)
      assert(
        [
          "styles",
          "components/workbench/" + entry,
          "components/workbench/registry-binding",
          ...(entry === "workbench-view" ? ["lib/disposable"] : []),
        ].some((path) => id === join(library, "dist", path + ".js")),
        `Unexpected ${entry} dependency: ${id}`,
      );
  }
  const sessionModules = await browserModules("docs-example-sessions.ts");
  assert(sessionModules.has(join(library, "dist/components/chat/session-sidebar.js")));
  for (const id of sessionModules) {
    if (id.startsWith(join(library, "dist/components/")))
      assert(id.endsWith("/chat/session-sidebar.js"), `Unexpected session UI: ${id}`);
  }
  for (const [example, entry] of [
    ["exchange", "chat-turn"],
    ["transcript", "message-list"],
  ]) {
    const modules = await browserModules(`docs-example-${example}.ts`);
    assert(modules.has(join(library, `dist/components/chat/${entry}.js`)));
    for (const id of modules) {
      if (!id.startsWith(library + sep)) continue;
      assert(
        !/\/(?:host|composer|session-sidebar|chat-view)\.js$|\/adapters\//.test(id),
        `Unexpected ${example} dependency: ${id}`,
      );
      if (example === "exchange") assert(!id.endsWith("/message-list.js"), id);
    }
  }
  const catalogModules = await browserModules("docs-example-catalog.ts");
  assert.deepEqual(
    [...catalogModules].filter((id) => id.includes("/node_modules/")),
    [join(library, "dist/lib/catalog.js")],
  );
  const layoutModules = await browserModules("docs-example-layout-preferences.ts");
  assert(layoutModules.has(join(library, "dist/components/settings/layout-preferences.js")));
  for (const id of layoutModules) {
    if (id.startsWith(library + sep)) {
      assert(
        /\/dist\/(?:components\/settings\/[^/]+|styles)\.js$/.test(id),
        `Unexpected layout dependency: ${id}`,
      );
    }
  }
  const rows = await browserModules("docs-example-commit-list.ts");
  assert.deepEqual(
    [...rows].filter((id) => id.startsWith(library + sep)).sort(),
    [
      "commits-reader/commit-list",
      "commits-reader/commit-rows",
      "commits-reader/presentation",
      "lib/commit-graph",
      "styles",
    ].map((id) => join(library, "dist", id + ".js")),
  );
  for (const id of rows)
    assert(
      !id.includes("/node_modules/@jpahd/commits-core/"),
      "Standalone list imported reader state",
    );
  for (const entry of ["annotation-card", "annotation-provenance"]) {
    const modules = await browserModules(`docs-example-${entry}.ts`);
    assert.deepEqual(
      [...modules].filter((id) => id.startsWith(library + sep)).sort(),
      [`source-annotations/${entry}`, "source-annotations/annotation-item", "styles"]
        .map((id) => join(library, "dist", id + ".js"))
        .sort(),
    );
    for (const id of modules)
      assert(!id.includes("/node_modules/@jpahd/source-annotations/"), `${entry} needs types only`);
  }
  // A prior import in the registration smoke test can mask a dependency.
  // Inspect each browser graph independently, before tree shaking.
  const surfaces = ["file-tabs", "file-picker", "repository-tree", "source-preview"];
  for (const name of surfaces) {
    const entry = name + ".js";
    await writeFile(join(consumer.directory, entry), `import "@jpahd/chatworks/${name}";`);
    const graph = await browserModules(entry);
    assert.deepEqual(
      surfaces.filter((other) => graph.has(join(library, "dist/repository-ui", other + ".js"))),
      [name],
    );
  }
  for (const [name, helper] of [
    ["source-preview-controller", "contracts"],
    ["file-tab-drag-controller", "file-tab-dom"],
  ]) {
    const entry = name + ".js";
    await writeFile(join(consumer.directory, entry), `export * from "@jpahd/chatworks/${name}";`);
    const graph = await browserModules(entry);
    assert.deepEqual(
      [...graph].filter((id) => id.includes("/node_modules/")).sort(),
      [name, helper].sort().map((id) => join(library, "dist/repository-ui", id + ".js")),
    );
  }
  const modules = await browserModules("main.ts");
  for (const feature of ["source-annotations", "commits-reader", "repository-ui"]) {
    assert(
      [...modules].some((id) =>
        id.startsWith(
          join(consumer.directory, "node_modules/@jpahd/chatworks/dist", feature) + sep,
        ),
      ),
      `Feature not bundled: ${feature}`,
    );
  }
  for (const id of modules) {
    assert(!id.includes("__vite-browser-external"), `Server API leaked into browser bundle: ${id}`);
    assert(
      !id.startsWith(join(root, "src") + sep) &&
        (!id.includes(`${sep}@jpahd${sep}`) ||
          id.startsWith(join(consumer.directory, "node_modules") + sep)),
      `Source alias leaked into packed consumer: ${id}`,
    );
    assert(
      !/node_modules\/@jpahd\/(?:source-annotations|repository-core)\/dist\//.test(id),
      `Node service leaked into browser bundle: ${id}`,
    );
  }
  console.log("Packed public exports/declarations/browser graph and Lit deduplication passed");

  // A sibling consumer cannot resolve the full fixture's optional peers. Copy
  // the packed library: a symlink would resolve imports back in that fixture.
  const minimal = join(consumer.owned, "minimal");
  const deps = join(minimal, "node_modules");
  await cp(library, join(deps, "@jpahd/chatworks"), { recursive: true });
  await mkdir(join(deps, "@lit"));
  // Lit installs lit-html transitively; the emitted render types reference it directly.
  for (const name of ["lit", "lit-html", "@lit/context", "marked", "dompurify"]) {
    await symlink(
      realpathSync(join(consumer.directory, "node_modules", name)),
      join(deps, name),
      "dir",
    );
  }
  await cp(join(consumer.directory, "tsconfig.json"), join(minimal, "tsconfig.json"));
  await writeFile(
    join(minimal, "main.ts"),
    `
import { ContextProvider } from "@lit/context";
import { chatHostContext, repoHostContext, type ChatHost, type RepoHost } from "@jpahd/chatworks";
import type { ComposerRepository } from "@jpahd/chatworks/composer";
const files: RepoHost = {listTree: async () => ({entries: [], refResolved: "garden"})};
const direct: ComposerRepository = files;
document.createElement("cw-composer").repository = direct;
// @ts-expect-error The composer host does not expose Git history operations.
type HistoryRead = RepoHost["listCommits"];
// @ts-expect-error Activity summaries are not part of the component chat host.
type ActivitySummary = ChatHost["summarizeActivity"];
// @ts-expect-error Authentication belongs to the explicit adapter.
type RemovedAuth = import("@jpahd/chatworks/host").AuthHost;
// @ts-expect-error Configuration must not leak through the root either.
type RemovedConfig = import("@jpahd/chatworks").LlmConfigHost;
export function mount(host: ChatHost) {
  const parent = document.createElement("main");
  new ContextProvider(parent, { context: chatHostContext, initialValue: host });
  new ContextProvider(parent, { context: repoHostContext, initialValue: files });
  const view = document.createElement("cw-chat-view");
  view.repoId = "garden";
  parent.append(view);
  document.body.append(parent);
}
`,
  );
  consumer.run(process.execPath, [
    join(root, "node_modules/typescript/bin/tsc"),
    "-p",
    join(minimal, "tsconfig.json"),
  ]);
  const graph = await browserModules("main.ts", minimal);
  assert(graph.has(join(deps, "@jpahd/chatworks/dist/index.js")));
  for (const id of graph) {
    assert(
      !/node_modules\/(?:@connectrpc\/|@bufbuild\/|@jpahd\/(?!chatworks\/))/.test(id),
      `Unexpected optional dependency in default entry: ${id}`,
    );
  }
  console.log("Packed root types and browser graph passed without optional peers");
} finally {
  await consumer.dispose();
}
