/**
 * HTTP transport access control (src/server/http-auth.ts).
 */

import { describe, it, expect, vi } from "vitest";
import { bearerAuthenticator, isLoopbackHost, planHttpAuth, publicAuthenticator } from "../src/server/http-auth.js";
import { CallerRateLimiter } from "../src/server/rate-limit.js";

const TOKEN = "0123456789abcdef0123456789abcdef";

describe("isLoopbackHost", () => {
  it.each(["127.0.0.1", "127.8.9.10", "localhost", "LOCALHOST", "::1", "[::1]"])("%s is loopback", h => {
    expect(isLoopbackHost(h)).toBe(true);
  });
  it.each(["0.0.0.0", "::", "192.168.1.20", "10.0.0.5", "example.com", "128.0.0.1", "127.0.0.1.nip.io"])("%s is not", h => {
    expect(isLoopbackHost(h)).toBe(false);
  });
});

describe("planHttpAuth", () => {
  it("allows loopback without a token (the default)", () => {
    expect(planHttpAuth("127.0.0.1", {})).toEqual({ mode: "none", reason: "loopback" });
  });

  it("refuses a non-loopback bind without a token", () => {
    expect(() => planHttpAuth("0.0.0.0", {})).toThrow(/Refusing to serve HTTP on 0\.0\.0\.0.*MCP_AUTH_TOKEN/);
  });

  it("allows it with MCP_ALLOW_INSECURE_HTTP=1 (auth handled by a proxy)", () => {
    expect(planHttpAuth("0.0.0.0", { MCP_ALLOW_INSECURE_HTTP: "1" })).toEqual({ mode: "none", reason: "insecure-override" });
    expect(() => planHttpAuth("0.0.0.0", { MCP_ALLOW_INSECURE_HTTP: "true" })).toThrow(/Refusing/);
  });

  it("requires the token on any host once it is set", () => {
    expect(planHttpAuth("0.0.0.0", { MCP_AUTH_TOKEN: ` ${TOKEN} ` })).toEqual({ mode: "token", token: TOKEN });
    expect(planHttpAuth("127.0.0.1", { MCP_AUTH_TOKEN: TOKEN })).toEqual({ mode: "token", token: TOKEN });
  });

  it("rejects short tokens", () => {
    expect(() => planHttpAuth("0.0.0.0", { MCP_AUTH_TOKEN: "hunter2" })).toThrow(/at least 16 characters/);
  });
});

describe("bearerAuthenticator", () => {
  const auth = bearerAuthenticator(TOKEN);
  const req = (authorization?: string | string[]) => ({ headers: authorization === undefined ? {} : { authorization } }) as never;

  it("accepts the right bearer token", async () => {
    await expect(auth(req(`Bearer ${TOKEN}`))).resolves.toEqual({ authenticated: true });
    await expect(auth(req(`bearer ${TOKEN}`))).resolves.toEqual({ authenticated: true });
  });

  it.each([
    ["no header", undefined],
    ["a wrong token", "Bearer 0123456789abcdef0123456789abcdeX"],
    ["a token prefix", `Bearer ${TOKEN.slice(0, 20)}`],
    ["basic auth", `Basic ${Buffer.from(`user:${TOKEN}`).toString("base64")}`],
    ["the bare token", TOKEN],
  ])("rejects %s with a 401 response", async (_label, header) => {
    const err = await auth(req(header)).then(() => null, e => e);
    expect(err).toBeInstanceOf(Response);
    expect(err.status).toBe(401);
    expect(err.headers.get("WWW-Authenticate")).toMatch(/^Bearer /);
  });

  it("rejects a missing request (not used over stdio)", async () => {
    await expect(auth(undefined)).rejects.toBeInstanceOf(Response);
  });
});

describe("public mode", () => {
  it("plans an open server with MCP_PUBLIC=1 on any host", () => {
    expect(planHttpAuth("0.0.0.0", { MCP_PUBLIC: "1" })).toEqual({ mode: "public" });
  });

  it("refuses MCP_PUBLIC=1 together with MCP_AUTH_TOKEN", () => {
    expect(() => planHttpAuth("0.0.0.0", { MCP_PUBLIC: "1", MCP_AUTH_TOKEN: TOKEN })).toThrow(/Unset one of them/);
  });

  const request = (ip: string) =>
    ({ headers: { "cf-connecting-ip": ip, "cf-ipcountry": "US" }, socket: {} }) as unknown as import("node:http").IncomingMessage;

  it("accepts anonymous requests and attributes them to the caller", async () => {
    const auth = publicAuthenticator(new CallerRateLimiter({ perMinute: 5, perDay: 5 }));
    const session = await auth(request("203.0.113.9"));
    expect(session.authenticated).toBe(true);
    expect(session.caller).toMatchObject({ ip: "203.0.113.9", country: "US" });
  });

  it("answers a caller over its limit with 429 and Retry-After", async () => {
    const auth = publicAuthenticator(new CallerRateLimiter({ perMinute: 1, perDay: 5 }));
    await auth(request("203.0.113.9"));
    const thrown = await auth(request("203.0.113.9")).catch(e => e);
    expect(thrown).toBeInstanceOf(Response);
    expect(thrown.status).toBe(429);
    expect(Number(thrown.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await thrown.json()).toMatchObject({ error: "rate_limited" });
    await expect(auth(request("198.51.100.1"))).resolves.toMatchObject({ authenticated: true });
  });

  it("tells onRateLimited who was turned away and why, with the message it sends", async () => {
    const onRateLimited = vi.fn();
    const auth = publicAuthenticator(new CallerRateLimiter({ perMinute: 1, perDay: 5 }), onRateLimited);
    await auth(request("203.0.113.9"));
    expect(onRateLimited).not.toHaveBeenCalled();
    const thrown = await auth(request("203.0.113.9")).catch(e => e);
    const { message } = await thrown.json();
    expect(onRateLimited).toHaveBeenCalledWith(expect.objectContaining({ ip: "203.0.113.9" }), message);
  });
});
