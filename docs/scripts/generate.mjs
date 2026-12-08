// Auto-generates docs pages from compiled API modules.
// Produces: index.md, guide/tools.md, guide/data-sources.md, guide/api-keys.md, sources/<module>.md,
// generated-sidebar.json
// Run: npm run docs:generate

import { mkdirSync, readdirSync, rmSync, writeFileSync, existsSync } from "fs";
import { join, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "../..");
const APIS_DIR = join(ROOT, "dist/apis");
const GUIDE_DIR = join(__dirname, "../guide");
const SOURCES_DIR = join(__dirname, "../sources");

if (!existsSync(APIS_DIR)) {
  console.error("dist/apis not found — run `npm run build` first");
  process.exit(1);
}

// ── Load all modules ──

const apiDirs = readdirSync(APIS_DIR, { withFileTypes: true })
  .filter(d => d.isDirectory())
  .map(d => d.name)
  .sort();

const modules = [];

for (const dir of apiDirs) {
  try {
    const raw = await import(`file://${join(APIS_DIR, dir, "index.js").replace(/\\/g, "/")}`);
    const mod = raw.default ?? raw;
    modules.push({
      dir,
      name: mod.name ?? dir,
      displayName: mod.displayName ?? dir,
      category: mod.category ?? "Other",
      description: mod.description ?? "",
      auth: mod.auth ?? null,
      workflow: mod.workflow ?? null,
      tips: mod.tips ?? null,
      tools: mod.tools ?? [],
      prompts: mod.prompts ?? [],
      reference: mod.reference ?? null,
      domains: mod.domains ?? [],
      crossRef: mod.crossRef ?? [],
    });
  } catch (err) {
    console.error(`  WARN  ${dir}: ${err.message}`);
  }
}

const totalTools = modules.reduce((n, m) => n + m.tools.length, 0);
const totalPrompts = modules.reduce((n, m) => n + m.prompts.length, 0);
// "No key" = usable without any key (keyless, or the key is optional).
const noKeyApis = modules.filter(m => !m.auth || m.auth.optional).map(m => m.displayName);
const keyApis = modules.filter(m => m.auth && !m.auth.optional);
const optionalKeyApis = modules.filter(m => m.auth?.optional);

// ── Helpers ──

const CATEGORY_ORDER = [
  "Economic", "Legislative", "Financial", "Spending",
  "Health", "Safety", "Environment", "Justice",
  "Education", "Research", "Demographics",
  "Transportation", "Agriculture", "International", "Other",
];

function groupByCategory(mods) {
  const groups = {};
  for (const m of mods) {
    const cat = m.category;
    if (!groups[cat]) groups[cat] = [];
    groups[cat].push(m);
  }
  return groups;
}

function slugify(text) {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

/** "FRED (Federal Reserve Economic Data)" → "FRED" */
const shortName = m => m.displayName.replace(/\s*\(.*\)\s*$/, "").trim();

const firstSentence = text => {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  const end = t.search(/\.\s/);
  return end === -1 ? t : t.slice(0, end + 1);
};

const capitalize = s => s.charAt(0).toUpperCase() + s.slice(1);

/** A sentence of at most `max` characters: whole if it fits, else cut at a word with "…". */
const clip = (text, max) => text.length <= max ? `${text}.` : `${text.slice(0, text.lastIndexOf(" ", max)).replace(/[\s,;:—-]+$/, "")}…`;

/**
 * One page per data source, built only from that module's metadata (what it
 * covers, the questions it answers, its tools, how to use it, related sources),
 * so each page is specific to its agency.
 */
function sourcePage(m, all) {
  const name = shortName(m);
  const summary = m.description.replace(/[.\s]+$/, "");
  const related = all
    .filter(o => o !== m && o.domains.some(d => m.domains.includes(d)))
    .sort((a, b) => b.domains.filter(d => m.domains.includes(d)).length - a.domains.filter(d => m.domains.includes(d)).length)
    .slice(0, 6);
  const questions = [...new Set(m.crossRef.map(r => r.question))].slice(0, 8);
  const envVars = m.auth ? [].concat(m.auth.envVar) : [];
  const keyLine = !m.auth
    ? "No API key needed."
    : m.auth.optional
      ? `Works without a key; a free key (\`${envVars.join("`, `")}\`, [sign up](${m.auth.signup})) raises the rate limits.`
      : `Needs a free key: \`${envVars.join("`, `")}\` ([sign up](${m.auth.signup})).`;
  const docs = Object.entries(m.reference?.docs ?? {});
  const lines = [
    "---",
    "# Auto-generated — do not edit. Run: npm run docs:generate",
    `title: "${name} MCP Server"`,
    `description: "${escQuote(`${name} MCP server: ${clip(summary, 90)} Free hosted at mcp.us-public-data.org, or as a TypeScript SDK.`)}"`,
    "---",
    "",
    `# ${name} MCP server`,
    "",
    `**${m.displayName}**: ${summary}.`,
    "",
    `Use it through the free [hosted MCP server](/hosted/) at \`https://mcp.us-public-data.org/mcp\` (no install, no keys),`,
    `the [TypeScript SDK](/guide/sdk-usage) (\`us-gov-public-data/sdk/${m.dir}\`), or a [self-hosted](/guide/getting-started) server.`,
    "",
  ];
  if (questions.length) {
    lines.push("## Good for", "", ...questions.map(q => `- ${capitalize(q)}`), "");
  }
  lines.push(`## Tools (${m.tools.length})`, "", "| Tool | What it does |", "|---|---|");
  for (const t of m.tools) lines.push(`| \`${t.name}\` | ${escPipe(firstSentence(t.description))} |`);
  lines.push("");
  if (m.workflow || m.tips) {
    lines.push("## Tips", "");
    if (m.workflow) lines.push(`**Workflow:** ${escPipe(m.workflow)}`, "");
    if (m.tips) lines.push(escPipe(m.tips), "");
  }
  lines.push("## Self-hosting", "", keyLine, "");
  if (related.length) {
    lines.push("## Related data sources", "", related.map(o => `[${shortName(o)}](/sources/${o.dir})`).join(" · "), "");
  }
  if (docs.length) {
    lines.push("## Official documentation", "", ...docs.map(([label, url]) => `- [${label}](${url})`), "");
  }
  return lines.join("\n");
}

/** Format auth for display: `KEY_NAME`, `KEY_NAME` (optional), or "None" */
function fmtAuth(m) {
  if (!m.auth) return "None";
  const keys = `\`${[].concat(m.auth.envVar).join(", ")}\``;
  return m.auth.optional ? `${keys} (optional)` : keys;
}

/** Truncate at word boundary */
function truncate(s, max = 120) {
  if (s.length <= max) return s;
  const cut = s.lastIndexOf(" ", max);
  return s.slice(0, cut > 0 ? cut : max) + "...";
}

/** Escape pipe and backslash characters for markdown tables */
function escPipe(s) {
  return s.replace(/\\/g, "\\\\").replace(/\|/g, "\\|");
}

/** Escape backslashes and double quotes for a YAML double-quoted string */
function escQuote(s) {
  return s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

const grouped = groupByCategory(modules);
// ── 1. Generate tools.md ──

const toolSections = [];

for (const cat of CATEGORY_ORDER) {
  const mods = grouped[cat];
  if (!mods?.length) continue;

  let section = `## ${cat}\n\n`;

  for (const m of mods) {
    const toolRows = m.tools.map(t => {
      const desc = escPipe((t.description ?? "").split("\n")[0]);
      return `| \`${t.name}\` | ${desc} |`;
    });

    section += `### ${m.displayName}\n\n`;
    section += `**${m.tools.length} tools** · Auth: ${fmtAuth(m)}\n\n`;
    section += `| Tool | Description |\n|------|-------------|\n`;
    section += toolRows.join("\n");

    if (m.prompts.length) {
      section += `\n\n**Prompts:** ${m.prompts.map(p => `\`${p.name}\``).join(", ")}`;
    }
    section += "\n\n";
  }

  toolSections.push(section);
}

const toolsPage = `---
# Auto-generated — do not edit. Run: npm run docs:generate
description: "All ${totalTools} MCP tools and ${totalPrompts} prompts across ${modules.length} U.S. government data APIs, with parameters, grouped by agency."
---

# All Tools

**${totalTools} tools** across **${modules.length} APIs** · ${totalPrompts} prompts

${toolSections.join("\n---\n\n")}`;

writeFileSync(join(GUIDE_DIR, "tools.md"), toolsPage, "utf-8");
console.log(`tools.md: ${totalTools} tools, ${totalPrompts} prompts`);

// ── 2. Generate data-sources.md ──

const dsSections = [];

for (const cat of CATEGORY_ORDER) {
  const mods = grouped[cat];
  if (!mods?.length) continue;

  let section = `## ${cat}\n\n`;
  section += `| API | Tools | Description | Auth |\n`;
  section += `|-----|-------|-------------|------|\n`;

  for (const m of mods) {
    const desc = escPipe(truncate(m.description));
    section += `| **[${m.displayName}](/sources/${m.dir})** | ${m.tools.length} | ${desc} | ${fmtAuth(m)} |\n`;
  }

  dsSections.push(section);
}

const dataSourcesPage = `---
# Auto-generated — do not edit. Run: npm run docs:generate
description: "The ${modules.length} U.S. government and international data APIs behind the MCP server and SDK, grouped by category, with authentication and coverage."
---

# Data Sources

**${modules.length} APIs** · **${totalTools} tools** · ${noKeyApis.length} require no key

${dsSections.join("\n")}
## API Key Summary

**No key required (${noKeyApis.length}):** ${noKeyApis.join(", ")}

**Key required (${keyApis.length}):**

| Key | APIs | Get it |
|-----|------|--------|
${[...new Set(keyApis.flatMap(m => [].concat(m.auth.envVar)))].map(envVar => {
  const apis = keyApis.filter(m => [].concat(m.auth.envVar).includes(envVar));
  const signup = apis[0].auth.signup;
  return `| \`${envVar}\` | ${apis.map(m => m.displayName).join(", ")} | [Sign up](${signup}) |`;
}).join("\n")}

For setup instructions, see [API Keys](/guide/api-keys).
`;

writeFileSync(join(GUIDE_DIR, "data-sources.md"), dataSourcesPage, "utf-8");
console.log(`data-sources.md: ${modules.length} APIs in ${dsSections.length} categories`);

// ── 2b. One page per data source ──

rmSync(SOURCES_DIR, { recursive: true, force: true });
mkdirSync(SOURCES_DIR, { recursive: true });
for (const m of modules) writeFileSync(join(SOURCES_DIR, `${m.dir}.md`), sourcePage(m, modules), "utf-8");
console.log(`sources/: ${modules.length} pages`);

// ── 3. Generate sidebar fragments ──

// Tools sidebar: category → anchor links with tool count badge
const toolsSidebar = [];
for (const cat of CATEGORY_ORDER) {
  const mods = grouped[cat];
  if (!mods?.length) continue;
  const catTools = mods.reduce((n, m) => n + m.tools.length, 0);
  toolsSidebar.push({
    text: `<span style="display:flex;justify-content:space-between;width:100%">${cat}<span class="VPBadge tip">${catTools}</span></span>`,
    link: `/guide/tools#${slugify(cat)}`,
  });
}

// Data sources sidebar: category → its source pages
const dsSidebar = [];
for (const cat of CATEGORY_ORDER) {
  const mods = grouped[cat];
  if (!mods?.length) continue;
  dsSidebar.push({
    text: `<span style="display:flex;justify-content:space-between;width:100%">${cat}<span class="VPBadge tip">${mods.length}</span></span>`,
    collapsed: true,
    items: mods.map(m => ({ text: shortName(m), link: `/sources/${m.dir}` })),
  });
}

const sidebarData = { toolsSidebar, dsSidebar };
writeFileSync(
  join(__dirname, "../generated-sidebar.json"),
  JSON.stringify(sidebarData, null, 2),
  "utf-8"
);
console.log(`generated-sidebar.json: ${toolsSidebar.length} tool categories, ${dsSidebar.length} DS categories`);

// ── 4. Generate api-keys.md ──

const keyGroups = {};
for (const m of modules) {
  if (!m.auth) continue;
  for (const key of [].concat(m.auth.envVar)) {
    if (!keyGroups[key]) keyGroups[key] = { envVar: key, signup: m.auth.signup, apis: [] };
    keyGroups[key].apis.push(m.auth.optional ? `${m.displayName} (optional)` : m.displayName);
  }
}

const keyRows = Object.values(keyGroups).map(k =>
  `| \`${k.envVar}\` | ${k.apis.join(", ")} | [Sign up](${k.signup}) |`
);

const apiKeysPage = `---
# Auto-generated — do not edit. Run: npm run docs:generate
description: "Which U.S. government APIs need keys, where to get them free, and how to set them. ${noKeyApis.length} APIs work with no key at all."
---

# API Keys

**${noKeyApis.length} APIs work with no key at all.** The rest use free keys — most take under a minute to get.

## Setting Keys

::: tip Two options
**Option 1 — \`.env\` file** (recommended for local development):

Create a \`.env\` file in your project root:

\`\`\`bash
DATA_GOV_API_KEY=your_key_here
FRED_API_KEY=your_key_here
\`\`\`

**Option 2 — \`env\` block in MCP config** (recommended for VS Code / Claude Desktop):

Add keys directly in your MCP client config as shown in [Getting Started](/guide/getting-started).
:::

## Key Reference

| Key | APIs | Get it |
|-----|------|--------|
${keyRows.join("\n")}

## No-Key APIs (${noKeyApis.length})

These APIs work immediately — no signup required:

${noKeyApis.join(", ")}

::: info Optional keys for higher rate limits
These APIs work without a key; setting the key raises their rate limits. If the key is already in your environment for other modules, it's used automatically:

${optionalKeyApis.map(m => `- **${m.displayName}** — \`${[].concat(m.auth.envVar).join(", ")}\``).join("\n")}
- **CDC** — 1,000 req/hour without an app token (token support not yet implemented)
:::

## Contact Settings

Two agencies ask automated clients to identify themselves. Neither needs a signup:

| Variable | Used by | Value |
|----------|---------|-------|
| \`SEC_CONTACT_EMAIL\` | SEC EDGAR | Your email address. SEC's [fair access policy](https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data) asks for one and may block requests without it. |
| \`NWS_USER_AGENT\` | NWS (National Weather Service) | Your app name and contact, e.g. \`my-app (me@example.org)\`. Optional: a default naming this project is sent otherwise. |

Values left unchanged from \`.env.example\` (such as \`your_email@example.com\`) are ignored.
`;

writeFileSync(join(GUIDE_DIR, "api-keys.md"), apiKeysPage, "utf-8");
console.log(`api-keys.md: ${Object.keys(keyGroups).length} keys, ${noKeyApis.length} no-key APIs`);

// ── 5. Generate index.md (homepage) with live stats ──

const homePage = `---
layout: home
title: US Government Public Data MCP Server (Hosted, Free)
titleTemplate: false
description: "Free hosted MCP server for ${modules.length} U.S. government data APIs at mcp.us-public-data.org: no install, no keys. ${totalTools} tools for Treasury, FRED, BLS, Census, Congress, FEC, SEC, FDA, CDC and more."
hero:
  name: US Government Public Data
  text: Hosted MCP server for U.S. government data
  tagline: "mcp.us-public-data.org · ${modules.length} federal APIs · ${totalTools} tools · No install, no keys"
  actions:
    - theme: brand
      text: Connect
      link: /hosted/
    - theme: alt
      text: TypeScript SDK
      link: /guide/sdk-usage
    - theme: alt
      text: Self-host
      link: /guide/getting-started

features:
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/></svg>'
    title: Hosted, No Keys
    details: Point Claude, ChatGPT, Cursor or VS Code at mcp.us-public-data.org/mcp. Free, nothing to install, no API keys.
    link: /hosted/
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2 20h20"/><path d="M5 20V8l7-5 7 5v12"/><path d="M9 20v-4h6v4"/><path d="M9 12h.01"/><path d="M15 12h.01"/></svg>'
    title: ${modules.length} Government APIs
    details: Treasury, FRED, Congress, FEC, CDC, FDA, SEC, FBI, EPA, NOAA, and ${modules.length - 10} more — all through a single interface.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m16 12-4-4-4 4"/><path d="m16 12-4 4-4-4"/></svg>'
    title: Cross-Referenced Automatically
    details: Ask about a drug and get FDA adverse events, clinical trials, NIH grants, lobbying spend, and congressional activity in one query.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m10 12 2 2 4-4"/></svg>'
    title: ${noKeyApis.length} APIs Need No Key
    details: Treasury, Federal Register, USAspending, World Bank, CDC, FDA, EPA, and more work instantly. The rest use free keys.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/></svg>'
    title: Standalone SDK
    details: Every API is importable as a typed TypeScript client — no MCP server required. Caching, retry, and rate limiting built in.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z"/></svg>'
    title: Multiple Transports
    details: Works via stdio or HTTP Stream with any MCP client — VS Code Copilot, Claude Desktop, Cursor, or your own.
  - icon: '<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M10 2v2.343"/><path d="M14 2v6.343"/><path d="M12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"/><path d="m6.5 7 .564 2.258A2 2 0 0 0 9.002 11h5.996a2 2 0 0 0 1.938-1.742L17.5 7"/><path d="M4.44 15h15.12a2 2 0 0 1 1.94 2.49l-.9 3.6a2 2 0 0 1-1.94 1.51H5.34a2 2 0 0 1-1.94-1.51l-.9-3.6A2 2 0 0 1 4.44 15Z"/></svg>'
    title: Selective Loading
    details: Load only the modules you need for faster startup and smaller tool lists.
---

## Showcases

These long-form analyses were generated entirely from live government API data — no manual data entry. They demonstrate what's possible when cross-referencing multiple data sources.

| Analysis | What it shows | APIs used |
|----------|--------------|-----------|
| **[Worst-Case Impact](/guide/worst-case-analysis)** | PAC money to committee votes to measurable public cost — one case per party | Congress, FEC, FDIC, FRED, World Bank, Senate Lobbying |
| **[Best-Case Impact](/guide/best-case-analysis)** | Senators defying industry pressure to pass legislation with positive outcomes | Congress, FEC, Senate Lobbying, USAspending |
| **[Presidential Scorecard](/guide/presidential-economic-scorecard)** | Clinton through Trump II — identical metrics, side-by-side, with context | FRED, Treasury, Federal Register, Congress |
| **[Deficit Reduction](/guide/deficit-reduction-comparison)** | Best Democratic plan vs. best Republican plan, graded on realism | Treasury, FRED, USAspending, World Bank, Congress, BLS |

## Disclaimer

This project integrates **${modules.length}+ government APIs**, many of which have large, complex, or inconsistently documented schemas. AI is used as a tool throughout this project to help parse API documentation, generate type definitions, and scaffold tool implementations — making it possible to cover this much surface area and get people access to government data faster than would otherwise be feasible. While every effort has been made to ensure accuracy, some endpoints may return unexpected results, have incomplete parameter coverage, or behave differently than documented.

This is a community-driven effort — if you find something that's broken or could be improved, **please open an issue or submit a PR**. Contributions that fix edge cases, improve schema accuracy, or expand coverage are especially welcome. The goal is to make U.S. government data as accessible and reliable as possible, together.

All data is sourced from official U.S. government and international APIs — the server does not generate, modify, or editorialize any data. Data accuracy depends on the upstream government APIs. Correlation does not imply causation. This tool is for research and informational purposes — not legal, financial, medical, or policy advice.
`;

writeFileSync(join(__dirname, "../index.md"), homePage, "utf-8");
console.log(`index.md: ${modules.length} APIs, ${totalTools} tools, ${noKeyApis.length} no-key`);

console.log("Done.");

