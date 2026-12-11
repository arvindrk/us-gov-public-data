/**
 * What a public server shows outside the MCP endpoint itself:
 *
 * - `GET /` a small page for people who open the server URL in a browser,
 *   pointing them to the docs. It is `noindex`: the docs are what should rank.
 * - `GET /mcp/server-card` an MCP Server Card (SEP-2127), so clients and
 *   crawlers can discover the server without connecting.
 *
 * Both come from server.json, the MCP Registry listing, so the endpoint,
 * description and links are kept in one place.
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

/** The page shown at the server's root. */
export function landingPage(listing: ServerListing): string {
  const endpoint = listing.remotes?.find(r => r.type === "streamable-http")?.url ?? "";
  const docs = listing.websiteUrl ?? "";
  const title = escapeHtml(listing.title ?? listing.name);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${title} MCP server</title>
${docs ? `<link rel="canonical" href="${escapeHtml(docs)}">\n<link rel="icon" href="${escapeHtml(docs)}favicon.ico">` : ""}
<style>body{font:16px/1.6 system-ui,sans-serif;max-width:40rem;margin:4rem auto;padding:0 1rem;color:#1f2937}code{background:#f3f4f6;padding:.2rem .4rem;border-radius:4px}</style>
</head>
<body>
<h1>${title} MCP server</h1>
<p>${escapeHtml(listing.description)}</p>
<p>This address is an MCP server, not a website. Add it to an MCP client (Claude, ChatGPT, Cursor, VS Code):</p>
<p><code>${escapeHtml(endpoint)}</code></p>
${docs ? `<p><a href="${escapeHtml(docs)}hosted/">Setup guides for each client</a> · <a href="${escapeHtml(docs)}">Documentation</a></p>` : ""}
</body>
</html>
`;
}

/** The part of Hono's app these routes need. */
interface RouteHost {
  get(path: string, handler: (c: { html(body: string): Response; json(body: unknown): Response }) => Response): unknown;
}

/** Adds the root page and the Server Card. */
export function registerPublicPages(app: RouteHost, listing: ServerListing): void {
  const page = landingPage(listing);
  const card = serverCard(listing);
  app.get("/", c => c.html(page));
  app.get("/mcp/server-card", c => c.json(card));
}
