/**
 * Removing credentials from outgoing text (src/shared/redact.ts) and from the
 * HTTP client's errors (src/shared/client.ts).
 */

import { describe, it, expect, vi, afterEach } from "vitest";
import { REDACTED, redactSecrets } from "../src/shared/redact.js";
import { createClient } from "../src/shared/client.js";

const KEY = "s3cr3t/key+value=";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("redactSecrets", () => {
  it("replaces every occurrence, as written and URL-encoded", () => {
    const text = `bad key ${KEY} in https://api.example.gov/x?api_key=${encodeURIComponent(KEY)} (${KEY})`;
    expect(redactSecrets(text, [KEY])).toBe(`bad key ${REDACTED} in https://api.example.gov/x?api_key=${REDACTED} (${REDACTED})`);
  });

  it("ignores values too short to be keys", () => {
    expect(redactSecrets("limit 1000", ["1000"])).toBe("limit 1000");
  });

  it("leaves text without secrets alone", () => {
    expect(redactSecrets("HTTP 500", [])).toBe("HTTP 500");
  });
});

describe("HTTP client errors", () => {
  const client = () => createClient({
    baseUrl: "https://api.example.gov",
    name: "example",
    auth: { type: "query", envParams: { api_key: "EXAMPLE_API_KEY" } },
    cacheTtlMs: 0,
    maxRetries: 0,
  });

  it("never carry the API key when the upstream echoes the request URL", async () => {
    vi.stubEnv("EXAMPLE_API_KEY", KEY);
    vi.stubGlobal("fetch", vi.fn(async (url: string) => new Response(`Invalid request: ${url}`, { status: 400 })));
    const error = (await client().get("/series", { id: "GDP" }).catch((e: Error) => e)) as Error;
    expect(error.message).toMatch(/^example: HTTP 400 — Invalid request: https:\/\/api\.example\.gov\/series\?api_key=\[redacted\]&id=GDP/);
    expect(error.message).not.toContain(encodeURIComponent(KEY));
  });

  it("never carry the API key in errors the API reports with a 200", async () => {
    vi.stubEnv("EXAMPLE_API_KEY", KEY);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: `key ${KEY} is not allowed` })));
    const withCheck = createClient({
      baseUrl: "https://api.example.gov",
      name: "example",
      auth: { type: "query", envParams: { api_key: "EXAMPLE_API_KEY" } },
      cacheTtlMs: 0,
      checkError: data => (data as { error?: string }).error ?? null,
    });
    await expect(withCheck.get("/x")).rejects.toThrow(`example: key ${REDACTED} is not allowed`);
  });
});
