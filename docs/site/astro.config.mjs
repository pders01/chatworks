import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import manifest from "../../package.json" with { type: "json" };
import { unified } from "@astrojs/markdown-remark";
import starlight from "@astrojs/starlight";
import { defineConfig } from "astro/config";
import starlightLinksValidator from "starlight-links-validator";
import { createStarlightTypeDocPlugin } from "starlight-typedoc";
import { OptionDefaults } from "typedoc";
import { visit } from "unist-util-visit";

const site = new URL(process.env.DOCS_URL || "http://127.0.0.1:4174/");
const base = site.pathname.replace(/\/?$/, "/");

// Starlight and TypeDoc include the base already. Plain Markdown links don't.
function guideLinks() {
  return (tree) => {
    visit(tree, ["link", "definition", "image"], (node) => {
      // Packaged guides link to each other as sibling Markdown files.
      if (/^[\w-]+\.md$/.test(node.url)) node.url = "/guides/" + node.url.slice(0, -3) + "/";
      if (/^\/(?!\/)/.test(node.url) && !node.url.startsWith(base)) {
        node.url = base + node.url.slice(1);
      }
    });
  };
}

// Keep the Markdown shipped with the npm package as the single source for the guides.
const directory = "src/content/docs/guides";
mkdirSync(directory, { recursive: true });
const guides = manifest.files
  .filter((file) => /^docs\/[\w-]+\.md$/.test(file))
  .map((file) => {
    const [heading, ...body] = readFileSync("../../" + file, "utf8").split("\n");
    if (!heading.startsWith("# ")) throw new Error(`Missing guide title in ${file}`);
    const label = heading.replace(/^# /, "");
    const slug = file.slice("docs/".length, -3);
    writeFileSync(
      `${directory}/${slug}.md`,
      `---\ntitle: ${JSON.stringify(label)}\n---\n${body.join("\n")}`,
    );
    return { label, link: `/guides/${slug}/` };
  });

const references = [
  { label: "Chatworks API", output: "api", protocol: false },
  { label: "Generated git-chat protocol", output: "protocol", protocol: true },
].map(({ label, output, protocol }) => {
  const [typeDoc, sidebar] = createStarlightTypeDocPlugin();
  const entryPoints = Object.entries(manifest.exports)
    .filter(([name]) => name.startsWith("./proto/") === protocol)
    .map(([, entry]) => "../../" + entry.types);
  const plugin = typeDoc({
    entryPoints,
    output,
    tsconfig: "./tsconfig.reference.json",
    sidebar: { label, collapsed: true },
    typeDoc: {
      disableSources: true,
      entryFileName: "overview.md",
      excludeProtected: true,
      excludeExternals: !protocol,
      blockTags: [...OptionDefaults.blockTags, "@generated"],
    },
  });
  return { plugin, sidebar };
});

export default defineConfig({
  site: site.origin,
  base,
  markdown: { processor: unified({ remarkPlugins: [guideLinks] }) },
  server: { host: "127.0.0.1", port: 4174 },
  integrations: [
    starlight({
      title: "Chatworks",
      expressiveCode: { defaultProps: { wrap: true } },
      sidebar: [
        { label: "Display a chat turn", link: "/" },
        { label: "Choose an integration", link: "/integration/" },
        ...guides,
        ...references.map(({ sidebar }) => sidebar),
      ],
      plugins: [...references.map(({ plugin }) => plugin), starlightLinksValidator()],
    }),
  ],
});
