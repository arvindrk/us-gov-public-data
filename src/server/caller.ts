/**
 * Who is calling the public HTTP server, read from the request.
 *
 * In public mode the server sits behind a Cloudflare Tunnel and has no open
 * ports, so every request arrives through Cloudflare, which sets the visitor's
 * IP and location headers and overwrites any the client sent. Outside public
 * mode those headers are not trusted and only the socket address is used.
 */

import type { IncomingHttpHeaders } from "node:http";

export interface Caller {
  ip: string | null;
  userAgent: string | null;
  country: string | null;
  region: string | null;
  regionCode: string | null;
  city: string | null;
  postalCode: string | null;
  timezone: string | null;
  continent: string | null;
  latitude: number | null;
  longitude: number | null;
}

export interface CallerRequest {
  headers: IncomingHttpHeaders;
  socket?: { remoteAddress?: string };
}

function header(headers: IncomingHttpHeaders, name: string): string | null {
  const raw = headers[name];
  const value = (Array.isArray(raw) ? raw[0] : raw)?.trim();
  return value ? value : null;
}

function coordinate(headers: IncomingHttpHeaders, name: string): number | null {
  const value = header(headers, name);
  const n = value === null ? Number.NaN : Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The caller's IP, user agent and (behind Cloudflare) location. */
export function callerFromRequest(req: CallerRequest, trustCloudflare: boolean): Caller {
  const { headers } = req;
  const cf = (name: string) => (trustCloudflare ? header(headers, name) : null);
  // "XX" and "T1" are Cloudflare's codes for an unknown country and Tor.
  const country = cf("cf-ipcountry");
  return {
    ip: cf("cf-connecting-ip") ?? req.socket?.remoteAddress ?? null,
    userAgent: header(headers, "user-agent"),
    country: country === "XX" ? null : country,
    region: cf("cf-region"),
    regionCode: cf("cf-region-code"),
    city: cf("cf-ipcity"),
    postalCode: cf("cf-postal-code"),
    timezone: cf("cf-timezone"),
    continent: cf("cf-ipcontinent"),
    latitude: trustCloudflare ? coordinate(headers, "cf-iplatitude") : null,
    longitude: trustCloudflare ? coordinate(headers, "cf-iplongitude") : null,
  };
}
