/**
 * Which upstream requests a tool call made.
 *
 * Each tool call runs inside an AsyncLocalStorage context. The HTTP client
 * records every request in it, failed ones included: the URL without
 * credentials (the same identity used for cache keys), when it was fetched,
 * whether it came from the cache, how it went, and where its body was stored
 * when a response sink keeps bodies (response-sink.ts). The server adds the
 * successful ones to the result's `meta.sources`, so a model can cite where
 * numbers came from, and the usage log keeps them all.
 *
 * Contexts nest: a request is recorded in every enclosing one, so a wrapper
 * around a tool (usage logging) sees the same sources as the tool's own.
 */

import { AsyncLocalStorage } from "node:async_hooks";

export interface SourceRecord {
  /** Request URL without API keys or other credentials. */
  url: string;
  method: "GET" | "POST";
  /** When the response was received, or the request failed (epoch ms). */
  fetchedAt: number;
  /** True when served from the response cache, or from the cache of recent rejections. */
  cached: boolean;
  /** HTTP status of the last response, when one arrived. */
  status?: number;
  /** Why the request failed, with credentials removed. Absent on success. */
  error?: string;
  /** Requests sent, retries included. Absent when nothing was sent. */
  attempts?: number;
  /** Time spent on the request, retries included. */
  durationMs?: number;
  /** Size of the response body in UTF-8 bytes. Present only when a response sink is registered. */
  responseBytes?: number;
  /** Where the response sink stores the body (response-sink.ts). Absent when it dropped it. */
  responseKey?: string;
}

const storage = new AsyncLocalStorage<SourceRecord[][]>();

/** Record a request in every enclosing tool call context (no-op outside one). */
export function recordSource(source: SourceRecord): void {
  for (const sources of storage.getStore() ?? []) sources.push(source);
}

/** Run `fn`, collecting the sources recorded while it runs. */
export async function trackSources<T>(fn: () => Promise<T>): Promise<{ result: T; sources: SourceRecord[] }> {
  const sources: SourceRecord[] = [];
  const result = await storage.run([...(storage.getStore() ?? []), sources], fn);
  return { result, sources };
}
