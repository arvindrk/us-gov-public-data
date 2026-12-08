import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { HeadConfig, PageData, SiteConfig } from "vitepress";

export const SITE_URL = "https://docs.us-public-data.org";
export const SITE_NAME = "US Government Public Data MCP";
export const SITE_DESCRIPTION =
  "Free hosted MCP server for 40+ U.S. government data APIs at mcp.us-public-data.org: no install, no keys. 350+ tools for Treasury, FRED, BLS, Census, Congress, FEC, SEC, FDA, CDC and more, plus a TypeScript SDK.";
const REPO_URL = "https://github.com/arvindrk/us-gov-public-data";
const NPM_URL = "https://www.npmjs.com/package/us-gov-public-data";
const OG_IMAGE = `${SITE_URL}/og-image.png`;

const author = { "@type": "Person", name: "Arvind Ram Singh Kishore", url: "https://github.com/arvindrk" };

/** Site-wide structured data: the docs site and the open-source package it documents. */
export const jsonLd = JSON.stringify({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: `${SITE_URL}/`, name: SITE_NAME, description: SITE_DESCRIPTION, inLanguage: "en-US" },
    {
      "@type": "SoftwareSourceCode",
      "@id": `${SITE_URL}/#software`,
      name: "us-gov-public-data",
      description: SITE_DESCRIPTION,
      url: `${SITE_URL}/`,
      codeRepository: REPO_URL,
      sameAs: [REPO_URL, NPM_URL],
      programmingLanguage: "TypeScript",
      runtimePlatform: "Node.js",
      license: "https://opensource.org/licenses/MIT",
      image: `${SITE_URL}/icon.png`,
      keywords: "MCP, Model Context Protocol, government data, open data, TypeScript SDK, AI agents",
      author,
    },
  ],
});

/** URL path of a page: "guide/x.md" → "/guide/x", "index.md" → "/". */
function pagePath(relativePath: string): string {
  return `/${relativePath.replace(/(^|\/)index\.md$/, "$1").replace(/\.md$/, "")}`;
}

/** A unique description for pages without one in frontmatter (mainly the generated SDK reference). */
function fallbackDescription(page: PageData): string {
  if (page.relativePath.startsWith("api/")) {
    return `${page.title}: SDK reference for the us-gov-public-data TypeScript package for U.S. government data APIs.`;
  }
  return `${page.title}: ${SITE_DESCRIPTION}`;
}

interface PageEntry { path: string; title: string; description: string }
const pages = new Map<string, PageEntry>();

/** Per-page canonical URL, Open Graph and Twitter tags; records pages for llms.txt. */
export function transformPageData(page: PageData): void {
  if (page.isNotFound) return;
  const fm = page.frontmatter;
  page.description ||= fallbackDescription(page);
  const title = fm.titleTemplate === false ? page.title : `${page.title} | ${SITE_NAME}`;
  const url = `${SITE_URL}${pagePath(page.relativePath)}`;
  const head: HeadConfig[] = [
    ["link", { rel: "canonical", href: url }],
    ["meta", { property: "og:type", content: fm.layout === "home" ? "website" : "article" }],
    ["meta", { property: "og:site_name", content: SITE_NAME }],
    ["meta", { property: "og:locale", content: "en_US" }],
    ["meta", { property: "og:title", content: title }],
    ["meta", { property: "og:description", content: page.description }],
    ["meta", { property: "og:url", content: url }],
    ["meta", { property: "og:image", content: OG_IMAGE }],
    ["meta", { property: "og:image:width", content: "1200" }],
    ["meta", { property: "og:image:height", content: "630" }],
    ["meta", { property: "og:image:alt", content: "US Government Public Data: free hosted MCP server at mcp.us-public-data.org" }],
    ["meta", { name: "twitter:card", content: "summary_large_image" }],
    ["meta", { name: "twitter:image", content: OG_IMAGE }],
    ["meta", { name: "twitter:title", content: title }],
    ["meta", { name: "twitter:description", content: page.description }],
  ];
  fm.head = [...(fm.head ?? []), ...head];
  pages.set(page.relativePath, { path: pagePath(page.relativePath), title: page.title, description: page.description });
}

const stripFrontmatter = (md: string) => md.replace(/^---\n[\s\S]*?\n---\n/, "").trim();
const mdUrl = (path: string) => `${SITE_URL}${path.endsWith("/") ? `${path}index` : path}.md`;

const SECTIONS: { name: string; match: (p: string) => boolean }[] = [
  { name: "Hosted server", match: p => p.startsWith("hosted/") },
  { name: "About", match: p => /^(faq|compare|use-cases|privacy)\.md$/.test(p) },
  { name: "Guide", match: p => /^guide\/(getting-started|api-keys|mcp-usage|sdk-usage|code-mode|architecture|adding-modules)\.md$/.test(p) },
  { name: "Data sources", match: p => p.startsWith("sources/") },
  { name: "Reference", match: p => /^guide\/(tools|data-sources)\.md$/.test(p) || p === "api/index.md" },
  { name: "Showcases", match: p => p.startsWith("guide/") },
  // One entry per SDK module; per-symbol pages stay reachable via the sitemap and .md copies.
  { name: "Optional", match: p => /^api\/[^/]+\/namespaces\/[^/]+\/index\.md$/.test(p) },
];

/**
 * Writes AI-discovery files to the build output (https://llmstxt.org):
 * a Markdown copy of every page, llms.txt (index of pages and SDK modules) and
 * llms-full.txt (every page except the per-symbol SDK reference, in one file).
 */
export function buildEnd(site: SiteConfig): void {
  const sources = new Map<string, string>();
  for (const rel of site.pages) {
    const md = readFileSync(join(site.srcDir, rel), "utf-8");
    sources.set(rel, md);
    const out = join(site.outDir, rel);
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, md);
  }

  const remaining = [...pages.keys()].filter(rel => rel !== "index.md").sort();
  const lines = [
    `# ${SITE_NAME}`,
    "",
    `> ${SITE_DESCRIPTION}`,
    "",
    `Connect to the hosted MCP server at https://mcp.us-public-data.org/mcp (Streamable HTTP, no install or keys), run it with \`npx -y us-gov-public-data\` (stdio), or \`npm install us-gov-public-data\` (SDK). Source: ${REPO_URL}. Every page is also available as Markdown by adding \`.md\` to its URL. All docs in one file: ${SITE_URL}/llms-full.txt`,
  ];
  for (const { name, match } of SECTIONS) {
    const inSection = remaining.filter(match);
    if (!inSection.length) continue;
    lines.push("", `## ${name}`, "");
    for (const rel of inSection) {
      const p = pages.get(rel)!;
      lines.push(`- [${p.title}](${mdUrl(p.path)}): ${p.description}`);
      remaining.splice(remaining.indexOf(rel), 1);
    }
  }
  writeFileSync(join(site.outDir, "llms.txt"), `${lines.join("\n")}\n`);

  const full = [...pages.entries()]
    .filter(([rel]) => !rel.startsWith("api/") || rel === "api/index.md")
    .sort(([a], [b]) => (a === "index.md" ? -1 : b === "index.md" ? 1 : a.localeCompare(b)))
    .map(([rel, p]) => `<!-- Source: ${SITE_URL}${p.path} -->\n\n${stripFrontmatter(sources.get(rel) ?? "")}`);
  writeFileSync(join(site.outDir, "llms-full.txt"), `# ${SITE_NAME}\n\n> ${SITE_DESCRIPTION}\n\n${full.join("\n\n---\n\n")}\n`);
}
