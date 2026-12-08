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
  const page = landingPage(listing);

  it("is not indexed and points to the docs", () => {
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toContain('<link rel="canonical" href="https://docs.example.org/">');
    expect(page).toContain('href="https://docs.example.org/hosted/"');
  });

  it("shows the Streamable HTTP endpoint and escapes listing text", () => {
    expect(page).toContain("<code>https://mcp.example.org/mcp</code>");
    expect(page).toContain("Example &lt;Data&gt; MCP server");
    expect(page).toContain("Data &amp; more");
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
