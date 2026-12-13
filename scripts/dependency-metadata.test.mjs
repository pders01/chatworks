// SPDX-License-Identifier: MIT
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import test from "node:test";
import { posix } from "node:path";
import ts from "typescript";
import { consumerDocumentation, expectedArtifacts } from "./lib/artifacts.mjs";

const root = new URL("../", import.meta.url);

test("feature browser harnesses use public entries, not relative build or source paths", async () => {
  for (const feature of ["source-annotations", "commits-reader", "repository-ui"]) {
    const directory = new URL(`tests/${feature}/`, root);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".ts")) continue;
      const file = `tests/${feature}/${entry.name}`;
      const source = ts.createSourceFile(
        file,
        await readFile(new URL(entry.name, directory), "utf8"),
        ts.ScriptTarget.Latest,
      );
      for (const statement of source.statements) {
        if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
        const specifier = statement.moduleSpecifier;
        if (!specifier || !ts.isStringLiteral(specifier)) continue;
        if (!specifier.text.startsWith(".")) continue;
        assert.doesNotMatch(
          specifier.text,
          /(?:^|\/)(?:dist|src)(?:\/|$)/,
          `${file}: import public package exports, not leftover local artifacts`,
        );
      }
    }
  }
});

test("package metadata has versioned peers, not filesystem dependencies or layout overrides", async () => {
  const manifest = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.equal(manifest.overrides, undefined);
  for (const field of [
    "dependencies",
    "devDependencies",
    "peerDependencies",
    "optionalDependencies",
  ]) {
    for (const [name, version] of Object.entries(manifest[field] ?? {})) {
      assert.equal(typeof version, "string");
      assert.doesNotMatch(version, /(?:file|link|workspace|portal|patch):|^(?:[./\\]|[a-z]:)/i);
      if (Object.hasOwn(expectedArtifacts, name)) {
        assert.equal(
          field,
          "peerDependencies",
          "Unpublished packages must not become registry-resolved development dependencies",
        );
        assert.equal(version, expectedArtifacts[name]);
        assert.equal(
          manifest.peerDependenciesMeta[name]?.optional,
          true,
          "Install unrelated entries without attempting unpublished peers",
        );
      }
    }
  }
  for (const name of [
    "@jpahd/git-chat-protocol",
    "@jpahd/commits-core",
    "@jpahd/source-annotations",
  ]) {
    assert.equal(manifest.peerDependencies[name], expectedArtifacts[name]);
  }
});

test("only Lit and context are required peers for the default entry", async () => {
  const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  const required = Object.keys(pkg.peerDependencies).filter(
    (name) => !pkg.peerDependenciesMeta[name]?.optional,
  );
  assert.deepEqual(required.sort(), ["@lit/context", "lit"]);
  for (const name of ["@bufbuild/protobuf", "@connectrpc/connect", "@connectrpc/connect-web"]) {
    assert(pkg.peerDependencies[name], name);
    assert(pkg.devDependencies[name], name);
    assert(!pkg.dependencies[name], name);
  }
});

test("third-party lockfile contains no private artifact resolutions or filesystem locators", async () => {
  const bytes = await readFile(new URL("bun.lock", root), "utf8");
  // This project's text lockfile is JSON with trailing commas, not arbitrary JSON5.
  const lock = JSON.parse(bytes.replace(/,\s*([}\]])/g, "$1"));
  assert.doesNotMatch(bytes, /\b(?:file|link|workspace|portal|patch):/i);
  assert.equal(lock.workspaces[""].name, "@jpahd/chatworks");
  const pkg = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.deepEqual(
    lock.workspaces[""].optionalPeers,
    Object.keys(pkg.peerDependencies)
      .filter((name) => pkg.peerDependenciesMeta[name]?.optional)
      .sort(),
  );
  for (const name of Object.keys(expectedArtifacts)) {
    assert.equal(lock.packages[name], undefined);
    assert.equal(lock.workspaces[""].devDependencies[name], undefined);
  }
});

test("npm packaging explicitly includes consumer guides, not every document", async () => {
  const manifest = JSON.parse(await readFile(new URL("package.json", root), "utf8"));
  assert.deepEqual(manifest.files, [
    "dist",
    ...consumerDocumentation.map((name) => `docs/${name}`),
    "README.md",
    "LICENSE",
  ]);
});

test("relative links in packaged Markdown resolve inside its public documentation surface", async () => {
  const published = new Set(["README.md", ...consumerDocumentation.map((name) => `docs/${name}`)]);
  for (const file of published) {
    const source = await readFile(new URL(file, root), "utf8");
    for (const [, href] of source.matchAll(/\[[^\]]*\]\(([^\s)]+)\)/g)) {
      if (/^(?:https?:|mailto:|#)/.test(href)) continue;
      const path = decodeURIComponent(href.split(/[?#]/, 1)[0]);
      const target = posix.normalize(posix.join(posix.dirname(file), path));
      assert(published.has(target), `${file}: unpackaged documentation link ${href}`);
    }
  }
});
