/**
 * Access control for the HTTP Stream transport.
 *
 * The server holds API keys and spends their rate limits, so anything that
 * can reach the port can use them. The rule is:
 *
 * - With MCP_AUTH_TOKEN set, every MCP request must carry
 *   `Authorization: Bearer <token>`. That covers /mcp (POST, GET, DELETE)
 *   and the legacy /sse stream; /health and /ping stay open for probes.
 * - With MCP_PUBLIC=1, the server is open to anyone, behind a Cloudflare
 *   Tunnel: callers are anonymous, identified by IP, and rate limited
 *   (see caller.ts and rate-limit.ts).
 * - Without a token, the server listens only on loopback addresses.
 *   Binding anything else (MCP_HOST=0.0.0.0, a LAN address, …) is refused
 *   unless MCP_ALLOW_INSECURE_HTTP=1 says a proxy in front of it handles
 *   authentication.
 *
 * TLS isn't handled here; terminate it in a reverse proxy.
 */

import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { callerFromRequest, type Caller } from "./caller.js";
import type { CallerRateLimiter } from "./rate-limit.js";

export const MIN_TOKEN_LENGTH = 16;

export type HttpAuthPlan =
  | { mode: "public" }
  | { mode: "token"; token: string }
  | { mode: "none"; reason: "loopback" | "insecure-override" };

/** True for localhost, ::1 and 127.0.0.0/8. */
export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase().replace(/^\[(.*)\]$/, "$1");
  return h === "localhost" || h === "::1" || /^127(\.\d{1,3}){3}$/.test(h);
}

/**
 * Decide how the HTTP transport is protected for this host and environment.
 * Throws with an explanation when the combination is unsafe.
 */
export function planHttpAuth(host: string, env: NodeJS.ProcessEnv = process.env): HttpAuthPlan {
  const token = env.MCP_AUTH_TOKEN?.trim();
  if (env.MCP_PUBLIC === "1") {
    if (token) throw new Error("MCP_PUBLIC=1 serves anonymous callers, so MCP_AUTH_TOKEN would not be checked. Unset one of them.");
    return { mode: "public" };
  }
  if (token) {
    if (token.length < MIN_TOKEN_LENGTH) {
      throw new Error(
        `MCP_AUTH_TOKEN must be at least ${MIN_TOKEN_LENGTH} characters. ` +
        "Generate one with: openssl rand -hex 32",
      );
    }
    return { mode: "token", token };
  }
  if (isLoopbackHost(host)) return { mode: "none", reason: "loopback" };
  if (env.MCP_ALLOW_INSECURE_HTTP === "1") return { mode: "none", reason: "insecure-override" };
  throw new Error(
    `Refusing to serve HTTP on ${host} without authentication: anyone who can reach the port could use ` +
    "this server and its API keys. Set MCP_AUTH_TOKEN (clients send \"Authorization: Bearer <token>\"), " +
    "bind to 127.0.0.1, or set MCP_ALLOW_INSECURE_HTTP=1 if a reverse proxy in front of the server " +
    "authenticates requests.",
  );
}

const digest = (s: string) => createHash("sha256").update(s).digest();

/**
 * FastMCP `authenticate` hook that accepts `Authorization: Bearer <token>`.
 * Anything else is rejected with a thrown 401 Response, which FastMCP's HTTP
 * layer sends as is (including for the /sse stream).
 */
export function bearerAuthenticator(token: string) {
  const expected = digest(token);
  return async (req: IncomingMessage | undefined): Promise<ServerSession> => {
    const header = req?.headers.authorization;
    const value = Array.isArray(header) ? header[0] : header;
    const match = value ? /^Bearer\s+(\S+)\s*$/i.exec(value) : null;
    // Comparing fixed-length digests keeps the check constant-time.
    if (match && timingSafeEqual(digest(match[1]), expected)) return { authenticated: true };
    throw new Response(JSON.stringify({ error: "unauthorized", message: "Missing or invalid bearer token" }), {
      status: 401,
      statusText: "Unauthorized",
      headers: { "Content-Type": "application/json", "WWW-Authenticate": 'Bearer realm="us-gov-public-data"' },
    });
  };
}

/**
 * What `authenticate` resolves to for an HTTP request; tools read it as
 * `context.session`. Public mode adds the caller.
 */
export type ServerSession = {
  authenticated: true;
  caller?: Caller;
};

/**
 * FastMCP `authenticate` hook for public mode. Every request is accepted and
 * attributed to its caller unless the caller is over its rate limit, which is
 * answered with a 429 and Retry-After, after telling `onRateLimited`.
 */
export function publicAuthenticator(limiter: CallerRateLimiter, onRateLimited?: (caller: Caller, message: string) => void) {
  return async (req: IncomingMessage | undefined): Promise<ServerSession> => {
    const caller = callerFromRequest(req ?? { headers: {} }, true);
    const decision = limiter.check(caller.ip ?? "unknown");
    if (decision.allowed) return { authenticated: true, caller };
    const message = `Too many requests (per-${decision.limit} limit). Retry in ${decision.retryAfterSeconds}s.`;
    onRateLimited?.(caller, message);
    throw new Response(
      JSON.stringify({ error: "rate_limited", message }),
      {
        status: 429,
        statusText: "Too Many Requests",
        headers: { "Content-Type": "application/json", "Retry-After": String(decision.retryAfterSeconds) },
      },
    );
  };
}
