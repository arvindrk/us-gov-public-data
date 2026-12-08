/**
 * The columns every stored row carries about who made the request: the
 * caller (IP and Cloudflare location), the MCP client and the session.
 * Shared by usage records and feedback so both describe callers the same way.
 */

import type { ServerSession } from "./http-auth.js";

/** The part of FastMCP's tool context these columns come from. */
export interface ToolCallContext {
  session?: ServerSession;
  client?: { version?: { name?: string; version?: string } };
  sessionId?: string;
  requestId?: string;
}

export interface ContextColumns {
  ip: string | null;
  user_agent: string | null;
  country: string | null;
  region: string | null;
  region_code: string | null;
  city: string | null;
  postal_code: string | null;
  timezone: string | null;
  continent: string | null;
  latitude: number | null;
  longitude: number | null;
  client_name: string | null;
  client_version: string | null;
  session_id: string | null;
}

export function contextColumns(ctx: ToolCallContext | undefined): ContextColumns {
  const caller = ctx?.session?.caller;
  const client = ctx?.client?.version;
  return {
    ip: caller?.ip ?? null,
    user_agent: caller?.userAgent ?? null,
    country: caller?.country ?? null,
    region: caller?.region ?? null,
    region_code: caller?.regionCode ?? null,
    city: caller?.city ?? null,
    postal_code: caller?.postalCode ?? null,
    timezone: caller?.timezone ?? null,
    continent: caller?.continent ?? null,
    latitude: caller?.latitude ?? null,
    longitude: caller?.longitude ?? null,
    client_name: client?.name ?? null,
    client_version: client?.version ?? null,
    session_id: ctx?.sessionId ?? null,
  };
}
