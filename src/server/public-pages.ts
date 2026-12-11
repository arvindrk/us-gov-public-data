/**
 * What a public server shows outside the MCP endpoint itself:
 *
 * - `GET /` a landing page for people and crawlers that open the server URL:
 *   how to connect, what data it covers, and where it is listed. It is
 *   indexable under its own canonical URL and links into the docs for detail.
 * - `GET /mcp/server-card` an MCP Server Card (SEP-2127), so clients and
 *   crawlers can discover the server without connecting.
 *
 * Both come from server.json, the MCP Registry listing, so the endpoint,
 * description and links are kept in one place. The landing page also lists
 * the modules the server actually loaded.
 */

import { readFileSync } from "node:fs";

export const SERVER_CARD_SCHEMA = "https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json";

/** The fields of server.json these pages use. */
export interface ServerListing {
  name: string;
  title?: string;
  description: string;
  version: string;
  websiteUrl?: string;
  icons?: unknown[];
  repository?: unknown;
  remotes?: { type: string; url: string }[];
  packages?: { registryType: string; identifier: string }[];
}

/** What the landing page shows of each loaded module. */
export interface ListedModule {
  /** Folder name, which is also the module's docs page under /sources/. */
  name: string;
  displayName: string;
  category: string;
  tools: unknown[];
}

/** server.json beside the package, or undefined when it isn't shipped (the npm package omits it). */
export function readServerListing(url = new URL("../../server.json", import.meta.url)): ServerListing | undefined {
  try {
    return JSON.parse(readFileSync(url, "utf-8")) as ServerListing;
  } catch {
    return undefined;
  }
}

/** The Server Card: the listing's identity and remotes, without the npm package details. */
export function serverCard(listing: ServerListing): Record<string, unknown> {
  const { name, title, description, version, websiteUrl, icons, repository, remotes } = listing;
  return { $schema: SERVER_CARD_SCHEMA, name, title, description, version, websiteUrl, icons, repository, remotes };
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Marketplace listings that have no field in server.json. */
const MARKETPLACES = [
  {
    name: "Glama",
    href: "https://glama.ai/mcp/servers/arvindrk/us-gov-public-data",
    badge: "https://glama.ai/mcp/servers/arvindrk/us-gov-public-data/badges/score.svg",
  },
  {
    name: "LobeHub",
    href: "https://lobehub.com/mcp/arvindrk-us-gov-public-data",
    // LobeHub refuses to serve its own badge to other sites.
    badge: "https://img.shields.io/badge/LobeHub-listed-black",
  },
  {
    name: "mcprush",
    href: "https://mcprush.com/to/u-s-government-public-data-mcp?ref=badge",
    badge: "https://mcprush.com/badge/u-s-government-public-data-mcp/score.svg",
  },
];

const EXAMPLE_PROMPTS = [
  "Which PACs gave to members of the Senate Banking Committee, and how did those members vote on bank deregulation?",
  "How has the national debt changed over the last five years, and what does the Treasury pay in interest?",
  "What are the most reported adverse reactions for this drug, and has it been recalled?",
];

const KEYWORDS =
  "MCP server, hosted MCP server, remote MCP server, Model Context Protocol, U.S. government data, open data API, " +
  "public data, Treasury, FRED, BLS, Census, Congress, SEC, FDA, CDC, Claude, ChatGPT, Cursor, VS Code, AI agents";

const STYLE = `:root{color-scheme:light dark;--bg:#fff;--fg:#1f2937;--muted:#5b6472;--line:#e5e7eb;--card:#f9fafb;--link:#3451b2;--btn:#3451b2}
@media (prefers-color-scheme:dark){:root{--bg:#0b0b0c;--fg:#f3f4f6;--muted:#a1a1aa;--line:#27272a;--card:#18181b;--link:#a8b1ff;--btn:#3e63dd}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 system-ui,-apple-system,"Segoe UI",sans-serif}
main{max-width:46rem;margin:0 auto;padding:3rem 1.25rem 4rem}
header{text-align:center}
header img{border-radius:.75rem}
h1{margin:1rem 0 .5rem;font-size:clamp(1.75rem,5vw,2.5rem);line-height:1.15;letter-spacing:-.02em}
h2{margin:3rem 0 .75rem;font-size:1.25rem}
h3{margin:1.25rem 0 .25rem;font-size:1rem}
p{margin:.5rem 0}
a{color:var(--link)}
.lead{font-size:1.125rem;color:var(--muted)}
.card{margin-top:2rem;padding:1.25rem;border:1px solid var(--line);border-radius:.75rem;background:var(--card)}
code,pre{font:.875rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}
pre{margin:.5rem 0;padding:.75rem 1rem;overflow-x:auto;border:1px solid var(--line);border-radius:.5rem;background:var(--bg);user-select:all}
.actions,.badges{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem}
.btn{padding:.5rem .875rem;border:1px solid var(--line);border-radius:.5rem;background:var(--bg);color:var(--fg);font-size:.875rem;font-weight:600;text-decoration:none}
.btn.primary{border-color:var(--btn);background:var(--btn);color:#fff}
.muted,footer{color:var(--muted);font-size:.875rem}
ul{margin:.5rem 0;padding-left:1.25rem}
.sources{padding:0;list-style:none}
.sources li{padding:.375rem 0;border-bottom:1px solid var(--line)}
.badges img{display:block;height:20px}
footer{margin-top:3rem;padding-top:1.5rem;border-top:1px solid var(--line)}`;

/** The page shown at the server's root. */
export function landingPage(listing: ServerListing, modules: ListedModule[] = []): string {
  const e = escapeHtml;
  const endpoint = listing.remotes?.find(r => r.type === "streamable-http")?.url ?? "";
  const home = endpoint ? new URL("/", endpoint).href : "";
  const docs = listing.websiteUrl ?? "";
  const repo = (listing.repository as { url?: string } | undefined)?.url ?? "";
  const npm = listing.packages?.find(p => p.registryType === "npm")?.identifier ?? "";
  const slug = listing.name.split("/").pop() ?? listing.name;
  const name = `${listing.title ?? listing.name} MCP Server`;
  const toolCount = modules.reduce((n, m) => n + m.tools.length, 0);
  const coverage = modules.length
    ? `${toolCount} tools across ${modules.length} U.S. government data APIs`
    : "U.S. government data APIs";
  const description =
    `${listing.description} Connect Claude, ChatGPT, Cursor or VS Code to Treasury, FRED, BLS, Census, Congress, ` +
    "SEC, FDA, CDC and more.";

  const cursor = `https://cursor.com/install-mcp?name=${encodeURIComponent(slug)}&config=${encodeURIComponent(
    Buffer.from(JSON.stringify({ url: endpoint })).toString("base64"),
  )}`;
  const vscode = `https://vscode.dev/redirect?url=${encodeURIComponent(
    `vscode:mcp/install?${encodeURIComponent(JSON.stringify({ name: slug, type: "http", url: endpoint }))}`,
  )}`;

  const registry = "https://registry.modelcontextprotocol.io/v0.1/servers";
  const badges = [
    {
      name: "Official MCP Registry",
      href: `${registry}?search=${listing.name}`,
      badge:
        "https://img.shields.io/badge/dynamic/json?url=" +
        encodeURIComponent(`${registry}/${encodeURIComponent(listing.name)}/versions/latest`) +
        "&query=%24.server.version&label=MCP%20Registry&color=blue",
    },
    ...(npm
      ? [{ name: "npm", href: `https://www.npmjs.com/package/${npm}`, badge: `https://img.shields.io/npm/v/${npm}` }]
      : []),
    ...MARKETPLACES,
    ...(repo
      ? [{ name: "MIT license", href: `${repo}/blob/main/LICENSE`, badge: "https://img.shields.io/badge/License-MIT-yellow.svg" }]
      : []),
  ];

  const categories = new Map<string, ListedModule[]>();
  for (const m of modules) categories.set(m.category, [...(categories.get(m.category) ?? []), m]);
  const sourceLink = (m: ListedModule) =>
    docs ? `<a href="${e(docs)}sources/${e(m.name)}">${e(m.displayName)}</a>` : e(m.displayName);

  const faq = [
    {
      q: `What is the ${name}?`,
      a: `A Model Context Protocol (MCP) server that gives AI assistants live access to ${coverage}: economic, fiscal, health, legislative, financial, environmental and procurement data, straight from the official sources.`,
    },
    {
      q: "Is it free, and do I need API keys?",
      a: "It is free. The hosted server needs no install, no account and no API keys. Requests are rate limited per caller.",
    },
    {
      q: "Which AI clients work with it?",
      a: "Any MCP client that supports remote servers over Streamable HTTP, including Claude, Claude Code, ChatGPT, Cursor and VS Code. Clients without remote support can bridge it with mcp-remote.",
    },
    {
      q: "Where does the data come from?",
      a: "Every answer is fetched live from official U.S. government APIs, and each result lists the upstream requests it came from.",
    },
    {
      q: "Can I run it myself?",
      a: `Yes. It is open source under the MIT license${npm ? `, published on npm as ${npm}` : ""}, and also ships a typed TypeScript SDK.`,
    },
  ];

  const sameAs = [repo, ...badges.slice(0, -1).map(b => b.href)].filter(Boolean);
  const jsonLd = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${home}#website`, url: home, name, description, inLanguage: "en-US" },
      {
        "@type": "SoftwareApplication",
        "@id": `${home}#server`,
        name,
        description,
        url: home,
        applicationCategory: "DeveloperApplication",
        operatingSystem: "Any",
        softwareVersion: listing.version,
        license: "https://opensource.org/licenses/MIT",
        isAccessibleForFree: true,
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        ...(docs && { softwareHelp: { "@type": "CreativeWork", url: docs } }),
        sameAs,
      },
      {
        "@type": "FAQPage",
        mainEntity: faq.map(f => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
      },
    ],
  };

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(name)} | Free, No API Keys</title>
<meta name="description" content="${e(description)}">
<meta name="keywords" content="${e(KEYWORDS)}">
<meta name="robots" content="index,follow,max-image-preview:large">
<meta name="theme-color" content="#3451b2">
${home ? `<link rel="canonical" href="${e(home)}">` : ""}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${e(name)}">
<meta property="og:title" content="${e(name)}">
<meta property="og:description" content="${e(description)}">
${home ? `<meta property="og:url" content="${e(home)}">` : ""}
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${e(name)}">
<meta name="twitter:description" content="${e(description)}">
${
  docs
    ? `<meta property="og:image" content="${e(docs)}og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${e(name)}">
<meta name="twitter:image" content="${e(docs)}og-image.png">
<link rel="icon" href="${e(docs)}favicon.ico">
<link rel="apple-touch-icon" href="${e(docs)}apple-touch-icon.png">
<link rel="alternate" type="text/plain" href="${e(docs)}llms.txt" title="llms.txt">`
    : ""
}
<link rel="alternate" type="application/json" href="/mcp/server-card" title="MCP Server Card">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, "\\u003c")}</script>
<style>${STYLE}</style>
</head>
<body>
<main>
<header>
${docs ? `<img src="${e(docs)}logo.png" width="96" height="96" alt="${e(name)} logo">` : ""}
<h1>${e(name)}</h1>
<p class="lead">${e(listing.description)}</p>
<p class="muted">${e(coverage)}, for Claude, ChatGPT, Cursor, VS Code and any MCP client.</p>
</header>

<section class="card" aria-labelledby="connect">
<h2 id="connect" style="margin-top:0">Connect in one step</h2>
<p>Add this URL to an MCP client as a remote server (Streamable HTTP):</p>
<pre><code>${e(endpoint)}</code></pre>
<p>Claude Code:</p>
<pre><code>claude mcp add --transport http ${e(slug)} ${e(endpoint)}</code></pre>
<div class="actions">
<a class="btn primary" href="${e(cursor)}">Add to Cursor</a>
<a class="btn primary" href="${e(vscode)}">Install in VS Code</a>
${docs ? `<a class="btn" href="${e(docs)}hosted/">Setup guides for every client</a>` : ""}
</div>
</section>

<section aria-labelledby="ask">
<h2 id="ask">What you can ask</h2>
<ul>
${EXAMPLE_PROMPTS.map(prompt => `<li>${e(prompt)}</li>`).join("\n")}
</ul>
${docs ? `<p><a href="${e(docs)}use-cases">More use cases</a> · <a href="${e(docs)}compare">How it compares</a></p>` : ""}
</section>
${
  modules.length
    ? `
<section aria-labelledby="sources">
<h2 id="sources">${modules.length} government data sources, ${toolCount} tools</h2>
<ul class="sources">
${[...categories]
  .map(([category, mods]) => `<li><strong>${e(category)}:</strong> ${mods.map(sourceLink).join(" · ")}</li>`)
  .join("\n")}
</ul>
</section>`
    : ""
}

<section aria-labelledby="listed">
<h2 id="listed">Open source and listed on</h2>
<div class="badges">
${badges
  .map(b => `<a href="${e(b.href)}"><img src="${e(b.badge)}" alt="${e(b.name)}" height="20" loading="lazy"></a>`)
  .join("\n")}
</div>
</section>

<section aria-labelledby="faq">
<h2 id="faq">Questions</h2>
${faq.map(f => `<h3>${e(f.q)}</h3>\n<p>${e(f.a)}</p>`).join("\n")}
</section>

<footer>
${[
  docs && `<a href="${e(docs)}">Documentation</a>`,
  docs && `<a href="${e(docs)}guide/sdk-usage">TypeScript SDK</a>`,
  repo && `<a href="${e(repo)}">GitHub</a>`,
  npm && `<a href="https://www.npmjs.com/package/${e(npm)}">npm</a>`,
  docs && `<a href="${e(docs)}llms.txt">llms.txt</a>`,
  docs && `<a href="${e(docs)}privacy">Privacy</a>`,
]
  .filter(Boolean)
  .join(" · ")}
</footer>
</main>
</body>
</html>
`;
}

/** The part of Hono's app these routes need. */
interface RouteHost {
  get(path: string, handler: (c: { html(body: string): Response; json(body: unknown): Response }) => Response): unknown;
}

/** Adds the root page and the Server Card. */
export function registerPublicPages(app: RouteHost, listing: ServerListing, modules: ListedModule[] = []): void {
  const page = landingPage(listing, modules);
  const card = serverCard(listing);
  app.get("/", c => c.html(page));
  app.get("/mcp/server-card", c => c.json(card));
}
