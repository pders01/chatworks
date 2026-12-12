import { expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL(".", import.meta.url));
const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter(
  (path) => path.endsWith(".ts") && !path.endsWith(".test.ts"),
);

// Check every edge, including type imports, re-exports and lazy imports. An
// indirect dependency through a helper must not bypass the host boundary.
test("only integrations and the compatibility barrel may pull in RPC code", () => {
  const violations: string[] = [];
  for (const file of files) {
    if (/^(?:adapters\/|gen\/|index\.ts$)/.test(file)) continue;
    const source = readFileSync(join(root, file), "utf8");
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      const target = fileName.startsWith(".")
        ? relative(root, resolve(root, dirname(file), fileName))
        : fileName;
      if (
        /^(?:adapters\/|gen\/|index\.js$|@connectrpc\/|@bufbuild\/|@jpahd\/(?:git-chat-protocol|chatworks)(?:\/|$))/.test(
          target,
        )
      )
        violations.push(`${file} → ${target}`);
    }
  }
  expect(violations).toEqual([]);
});

test("helpers and primitives never import higher-level views", () => {
  const violations: string[] = [];
  for (const file of files) {
    const source = readFileSync(join(root, file), "utf8");
    for (const { fileName } of ts.preProcessFile(source, true, true).importedFiles) {
      if (!fileName.startsWith(".")) continue;
      const target = relative(root, resolve(root, dirname(file), fileName));
      const foundation = /^(?:lib\/|host\.ts|styles\.ts)/.test(file);
      const primitive = file.startsWith("components/primitives/");
      const view = /^(?:components\/|commits-reader\/|repository-ui\/|source-annotations\/)/.test(
        target,
      );
      if (
        (view && (foundation || (primitive && !target.startsWith("components/primitives/")))) ||
        (target.startsWith("components/compositions/") &&
          !file.startsWith("components/compositions/") &&
          file !== "index.ts")
      )
        violations.push(`${file} → ${target}`);
    }
  }
  expect(violations).toEqual([]);
});
