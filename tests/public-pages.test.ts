/**
 * The public server's landing page and MCP Server Card (src/server/public-pages.ts).
 */

import { describe, it, expect } from "vitest";
import {
  SERVER_CARD_SCHEMA, landingPage, readServerListing, registerPublicPages, serverCard, type ServerListing,
} from "../src/server/public-pages.js";

const listing: ServerListing = {
  name: "io.github.example/server",
  title: "Example <Data>",
  description: "Data & more",
  version: "1.2.3",
  websiteUrl: "https://docs.example.org/",
  icons: [{ src: "https://docs.example.org/icon.svg" }],
  repository: { url: "https://github.com/example/server", source: "github" },
  remotes: [{ type: "streamable-http", url: "https://mcp.example.org/mcp" }],
};

describe("serverCard", () => {
  it("keeps the listing's identity and remotes, under the Server Card schema", () => {
    const card = serverCard({ ...listing, packages: [{ identifier: "x" }] } as ServerListing);
    expect(card).toEqual({
      $schema: SERVER_CARD_SCHEMA,
      name: listing.name, title: listing.title, description: listing.description, version: "1.2.3",
      websiteUrl: listing.websiteUrl, icons: listing.icons, repository: listing.repository, remotes: listing.remotes,
    });
    expect(card).not.toHaveProperty("packages");
  });
});

describe("landingPage", () => {
  const modules = [
    { name: "fred", displayName: "FRED <Economic Data>", category: "Economic", tools: [{}, {}] },
    { name: "bls", displayName: "Bureau of Labor Statistics", category: "Economic", tools: [{}] },
    { name: "fda", displayName: "FDA", category: "Health", tools: [{}] },
  ];
  const page = landingPage({ ...listing, packages: [{ registryType: "npm", identifier: "example-server" }] }, modules);

  it("is indexable under its own canonical URL, with social and structured data", () => {
    expect(page).not.toContain("noindex");
    expect(page).toContain('<link rel="canonical" href="https://mcp.example.org/">');
    expect(page).toContain('<meta property="og:image" content="https://docs.example.org/og-image.png">');
    expect(page).toContain('<meta name="twitter:card" content="summary_large_image">');

    const jsonLd = /<script type="application\/ld\+json">(.*?)<\/script>/s.exec(page)?.[1] ?? "";
    expect(jsonLd).not.toContain("<");
    const types = (JSON.parse(jsonLd)["@graph"] as { "@type": string }[]).map(node => node["@type"]);
    expect(types).toEqual(["WebSite", "SoftwareApplication", "FAQPage"]);
  });

  it("shows the Streamable HTTP endpoint and escapes listing text", () => {
    expect(page).toContain("<code>https://mcp.example.org/mcp</code>");
    expect(page).toContain("<h1>Example &lt;Data&gt; MCP Server</h1>");
    expect(page).toContain("Data &amp; more");
  });

  it("builds one-click install links from the endpoint", () => {
    const config = Buffer.from(JSON.stringify({ url: "https://mcp.example.org/mcp" })).toString("base64");
    expect(page).toContain(`https://cursor.com/install-mcp?name=server&amp;config=${encodeURIComponent(config)}`);
    expect(page).toContain("https://vscode.dev/redirect?url=vscode%3Amcp%2Finstall%3F");
  });

  it("lists the loaded modules by category, linked to their docs pages", () => {
    expect(page).toContain("3 government data sources, 4 tools");
    expect(page).toContain('<a href="https://docs.example.org/sources/fred">FRED &lt;Economic Data&gt;</a>');
    expect(page).toContain("<strong>Economic:</strong>");
    expect(page.indexOf("Economic:")).toBeLessThan(page.indexOf("Health:"));
  });

  it("links the marketplace listings and docs", () => {
    expect(page).toContain('href="https://www.npmjs.com/package/example-server"');
    expect(page).toContain('href="https://registry.modelcontextprotocol.io/v0.1/servers?search=io.github.example/server"');
    expect(page).toContain('href="https://docs.example.org/hosted/"');
  });

  it("still renders without docs, modules or an npm package", () => {
    const bare = landingPage({ name: "x/bare", description: "Bare", version: "1.0.0" });
    expect(bare).toContain("<h1>x/bare MCP Server</h1>");
    expect(bare).not.toContain("undefined");
    expect(bare).not.toContain('id="sources"');
  });
});

describe("readServerListing", () => {
  it("reads this repository's server.json, and returns undefined when it is missing", () => {
    expect(readServerListing()?.name).toBe("io.github.arvindrk/us-gov-public-data");
    expect(readServerListing(new URL("file:///nonexistent/server.json"))).toBeUndefined();
  });
});

describe("registerPublicPages", () => {
  it("adds the root page and the Server Card", () => {
    const routes = new Map<string, (c: { html(b: string): Response; json(b: unknown): Response }) => Response>();
    registerPublicPages({ get: (path, handler) => routes.set(path, handler) }, listing);
    const c = { html: (b: string) => new Response(b), json: (b: unknown) => Response.json(b) };
    expect([...routes.keys()]).toEqual(["/", "/mcp/server-card"]);
    expect(routes.get("/mcp/server-card")!(c).headers.get("content-type")).toContain("application/json");
  });
});
