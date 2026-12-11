/**
 * Lightweight API client factory with caching, retry, and rate limiting.
 *
 * Instead of an abstract class with 7 virtual methods, this uses a config
 * object to create a client. Each module calls createClient() once.
 *
 * Features:
 *   - Disk-backed TTL cache (survives MCP server restarts)
 *   - Timeout (30s default)
 *   - Upstream connections kept open for reuse between calls
 *   - Retry with exponential backoff (429, 502, 503, 504)
 *   - Token-bucket rate limiting
 *   - Auth via query param, header, or request body
 *   - Remembers deterministic rejections for a few minutes instead of resending them
 *   - Every request, failed ones included, is recorded as a source
 *   - Response bodies go to the response sink, when the server registers one
 */

import { Agent } from "undici";
import { CacheStore, DiskCache, resolveCacheRoot } from "./disk-cache.js";
import { MissingCredentialsError, RateLimitedError, UpstreamError } from "./errors.js";
import { sdkLog } from "./log.js";
import { recordSource, type SourceRecord } from "./request-context.js";
import { redactSecrets } from "./redact.js";
import { responseSink } from "./response-sink.js";
import { withSpan } from "./tracing.js";

export { InvalidRequestError, MissingCredentialsError, RateLimitedError, UpstreamError } from "./errors.js";

// ─── Types ───────────────────────────────────────────────────────────

export interface ClientConfig {
  baseUrl: string;
  name: string;

  /** Auth configuration — how to attach credentials to requests */
  auth?: {
    /** Where to inject credentials: query string, request header, or POST body */
    type: "query" | "header" | "body";
    /**
     * Maps param/header names to env var names. Values are read from process.env at request time.
     * If the env var is unset, that param is silently omitted (graceful degradation).
     *
     * Examples:
     *   Single key:    envParams: { api_key: "FRED_API_KEY" }
     *   Key + email:   envParams: { key: "AQS_API_KEY", email: "AQS_EMAIL" }
     *   Bearer token:  envParams: { Authorization: "HUD_USER_TOKEN" }  (with prefix: "Bearer ")
     */
    envParams: Record<string, string>;
    /** Static params included on every authenticated request (e.g. { file_type: "json" } for FRED) */
    extraParams?: Record<string, string>;
    /** For header auth: prefix prepended to the first envParams value (e.g. "Bearer ") */
    prefix?: string;
  };

  /** Rate limiting */
  rateLimit?: { perSecond: number; burst: number };

  /** Default headers on every request (e.g. User-Agent for SEC) */
  defaultHeaders?: Record<string, string>;

  /** Cache TTL in ms (default: 5 min). Government data often updates daily/weekly — set
   *  higher for infrequent data: 1 hour = 3_600_000, 1 day = 86_400_000. Set 0 to disable. */
  cacheTtlMs?: number;

  /** Timeout in ms for one attempt, including reading the body (default: 30000) */
  timeoutMs?: number;

  /**
   * Overall deadline in ms for one request across all retries and backoff
   * (default: max(45000, timeoutMs)). Keeps tool calls inside typical MCP
   * client request timeouts.
   */
  deadlineMs?: number;

  /** Max retries for transient errors (429, 502, 503, 504). Default: 2. A retry is
   *  sent only if the rate limit has a token free; it never waits for one.
   *  Increase for notoriously flaky upstream APIs (e.g. FBI CDE). */
  maxRetries?: number;

  /** Custom error detector — some APIs return 200 OK with errors in the body */
  checkError?: (data: unknown) => string | null;

  /** Treat successful empty/204 bodies as null instead of a JSON parse error. */
  emptyBodyAsNull?: boolean;
}

/** Param values: string, number, string[] (for repeated keys like facets[series][]), or undefined to skip */
export type ParamValue = string | number | string[] | undefined;
export type Params = Record<string, ParamValue>;

/**
 * Shorthand for building query param objects. Drops `undefined`, `null`, and `""`.
 * Booleans become `"true"`/`"false"`. Arrays pass through (for repeated keys like `facets[series][]`).
 *
 * @example
 *   const { fromDateTime, toDateTime } = opts;
 *   const params = qp({ limit: opts.limit ?? 20, fromDateTime, toDateTime });
 *
 *   // rename a key + set a default
 *   const params = qp({ limit: 50, p_zip: opts.zip, sort: opts.sort ?? "desc" });
 */
export function qp(
  obj: Record<string, string | number | boolean | string[] | undefined | null>,
): Params {
  const out: Params = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null || v === "") continue;
    if (typeof v === "boolean") { out[k] = String(v); continue; }
    out[k] = v;
  }
  return out;
}

export interface ApiClient {
  get<T = unknown>(path: string, params?: Params): Promise<T>;
  /** GET returning the raw response body as text (for non-JSON endpoints like XML or CSV). */
  getText(path: string, params?: Params): Promise<string>;
  post<T = unknown>(path: string, body?: Record<string, unknown>, params?: Params): Promise<T>;
  clearCache(): void;
}

// ─── Token Bucket Rate Limiter ───────────────────────────────────────
//
// Queue-based token bucket that guarantees:
//   - Correct rate limiting even under concurrent acquire() calls
//   - FIFO fairness: callers are served in the order they arrive
//   - No thundering-herd: a single drain loop releases waiters one at a time
//   - Batch release: if multiple tokens accumulated while sleeping, all
//     eligible waiters are released in one pass
//   - Bounded wait: the rate is fixed and order is FIFO, so a caller's wait is
//     known on arrival; one that would wait too long is turned away at once
//
// NOTE: "Token" here refers to the classic rate-limiting concept (permission
// slips for API calls), NOT LLM/AI tokens. The name follows the standard
// CS algorithm: https://en.wikipedia.org/wiki/Token_bucket

export class TokenBucket {
  private tokens: number;
  private lastRefill: number;
  private readonly queue: Array<() => void> = [];
  private timer: ReturnType<typeof setTimeout> | null = null;

  constructor(private readonly max: number, private readonly rate: number) {
    this.tokens = max;
    this.lastRefill = Date.now();
  }

  /** Refill tokens based on elapsed time since the last refill. */
  private refill(): void {
    const now = Date.now();
    this.tokens = Math.min(
      this.max,
      this.tokens + ((now - this.lastRefill) / 1000) * this.rate,
    );
    this.lastRefill = now;
  }

  /**
   * Wait until a token is available, respecting FIFO order. Resolves false at
   * once, without queueing or taking a token, if the wait would exceed `maxWaitMs`.
   */
  async acquire(maxWaitMs = Infinity): Promise<boolean> {
    this.refill();

    // Fast path: token available and nobody queued ahead of us
    if (this.tokens >= 1 && this.queue.length === 0) {
      this.tokens -= 1;
      return true;
    }

    if (((this.queue.length + 1 - this.tokens) / this.rate) * 1000 > maxWaitMs) return false;

    // Slow path: join the queue and wait for the drain loop to release us
    return new Promise<boolean>(resolve => {
      this.queue.push(() => resolve(true));
      this.scheduleDrain();
    });
  }

  /** Number of callers currently waiting for a token. */
  get pending(): number {
    return this.queue.length;
  }

  /** Ensure a drain timer is running to release queued callers. */
  private scheduleDrain(): void {
    if (this.timer !== null) return;

    const drain = (): void => {
      this.timer = null;
      this.refill();

      // Release as many queued callers as tokens allow
      while (this.queue.length > 0 && this.tokens >= 1) {
        this.tokens -= 1;
        this.queue.shift()!();
      }

      // Reschedule if more waiters remain
      if (this.queue.length > 0) {
        const waitMs = Math.ceil(((1 - this.tokens) / this.rate) * 1000);
        this.timer = setTimeout(drain, Math.max(waitMs, 1));
      }
    };

    const waitMs = Math.ceil(((1 - this.tokens) / this.rate) * 1000);
    this.timer = setTimeout(drain, Math.max(waitMs, 1));
  }
}

// ─── Disk-backed TTL Cache ────────────────────────────────────────────
//
// One file per response under the user's private cache directory; see
// disk-cache.ts. Shared by every client in the process, and created on
// first use so that importing the SDK touches no files.

let sharedStore: CacheStore | undefined;

function cacheStore(): CacheStore {
  return (sharedStore ??= new CacheStore({ root: resolveCacheRoot() }));
}

/** Wait for background cache maintenance (the size scan and LRU sweeps) to finish. */
export async function flushDiskCache(): Promise<void> {
  await sharedStore?.idle();
}

/** Directory holding the cache entries, or null when the disk cache is disabled. */
export function diskCachePath(): string | null {
  return cacheStore().root;
}

// ─── Timeouts and retry logic ────────────────────────────────────────
//
// Each attempt gets an AbortSignal.timeout() that stays armed while the
// response body is read, so a stalled body can't hang a tool call. All
// attempts (plus backoff sleeps) share an overall deadline so retries can't
// outlast a typical MCP client's request timeout (~60s).

const RETRYABLE = [429, 502, 503, 504];

/**
 * Connections to upstream APIs, shared by every client. Few upstreams advertise
 * an idle timeout (undici honors those that do), so Node's 4s default would
 * redo the TLS handshake for calls seconds apart. 60s stays under the shortest
 * idle timeout observed upstream (65s), so a reused socket isn't one the server
 * just closed. Passed per request: the SDK leaves the global dispatcher alone.
 */
const upstreamAgent = new Agent({ keepAliveTimeout: 60_000 });

/** Node's fetch takes undici's `dispatcher` option, which the DOM RequestInit type doesn't declare. */
type UpstreamRequestInit = RequestInit & { dispatcher: Agent };

/** Longest Retry-After we'll wait inside a tool call; beyond this we fail fast. */
export const MAX_RETRY_AFTER_MS = 20_000;

/** Default overall deadline for one client request, across all retries. */
export const DEFAULT_DEADLINE_MS = 45_000;

/** Least time left before the deadline that is worth starting an attempt with. */
const MIN_ATTEMPT_MS = 1_000;

/** An error that must not be retried (e.g. an excessive Retry-After). */
class FatalRequestError extends UpstreamError {}

/** How long a deterministic rejection (4xx other than auth and rate limits, or an error in the body) is remembered. */
export const REJECTION_TTL_MS = 5 * 60_000;

/** Most rejections remembered per client; the oldest are forgotten first. */
export const MAX_REJECTIONS = 500;

/** Longest error text kept in a source record. */
const MAX_SOURCE_ERROR_LENGTH = 500;

/**
 * Parse a `Retry-After` header value.
 * RFC 7231 allows either delta-seconds (an integer) or an HTTP-date.
 * Returns the wait time in ms, or null if the header is absent/unparseable.
 */
function parseRetryAfter(header: string | null): number | null {
  if (!header) return null;
  const trimmed = header.trim();
  // Delta-seconds form
  if (/^\d+$/.test(trimmed)) {
    return parseInt(trimmed, 10) * 1000;
  }
  // HTTP-date form (e.g. "Wed, 21 Oct 2026 07:28:00 GMT")
  const dateMs = Date.parse(trimmed);
  if (!Number.isNaN(dateMs)) {
    return Math.max(0, dateMs - Date.now());
  }
  return null;
}

/** Exponential backoff with full jitter; prevents synchronized retry stampedes. */
function backoffDelay(attempt: number): number {
  const base = 1000 * 2 ** attempt;
  return Math.floor(base * (0.5 + Math.random() * 0.5));
}

function isTimeoutError(e: unknown): boolean {
  return e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError");
}

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Fetch with retries. `sent.count` is the number of requests sent, retries included. */
async function fetchRetry(
  url: string,
  init: RequestInit | undefined,
  timeoutMs: number,
  limiter: TokenBucket,
  name: string,
  maxRetries: number,
  deadlineMs: number,
  sent: { count: number },
): Promise<Response> {
  const started = Date.now();
  const remaining = () => deadlineMs - (Date.now() - started);
  let lastErr: Error | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    // Retries never queue: behind first attempts they pile up during an outage and slow the API long after it.
    const maxWaitMs = attempt === 0 ? remaining() - MIN_ATTEMPT_MS : 0;
    const admitted = await withSpan("rate_limit.wait", { "govdata.api": name }, () => limiter.acquire(maxWaitMs));
    if (!admitted) {
      throw lastErr ?? new RateLimitedError(`${name}: the rate limit for this API can't send the request within the ${Math.round(deadlineMs / 1000)}s deadline. Try again in a few seconds.`);
    }
    const budget = Math.min(timeoutMs, remaining());
    if (budget <= 0) break;
    try {
      sent.count++;
      const attemptInit: UpstreamRequestInit = { ...init, dispatcher: upstreamAgent, signal: AbortSignal.timeout(budget) };
      const res = await fetch(url, attemptInit);
      if (RETRYABLE.includes(res.status) && attempt < maxRetries) {
        const retryAfterMs = parseRetryAfter(res.headers.get("Retry-After"));
        if (retryAfterMs !== null && retryAfterMs > MAX_RETRY_AFTER_MS) {
          await res.body?.cancel().catch(() => {});
          throw new FatalRequestError(
            `${name}: HTTP ${res.status} — the API asked to retry after ${Math.ceil(retryAfterMs / 1000)}s ` +
            `(rate limited). Try again later.`,
            res.status,
          );
        }
        const delay = retryAfterMs ?? backoffDelay(attempt);
        // Not enough time left for another attempt: surface this response.
        if (delay >= remaining() - MIN_ATTEMPT_MS) return res;
        await res.body?.cancel().catch(() => {});
        lastErr = new UpstreamError(`${name}: HTTP ${res.status}`, res.status);
        sdkLog().warn(
          { api: name, status: res.status, delayMs: delay, attempt: attempt + 1, maxRetries },
          `${name}: HTTP ${res.status}, retry in ${delay}ms (${attempt + 1}/${maxRetries})`,
        );
        await sleep(delay);
        continue;
      }
      return res;
    } catch (e) {
      if (e instanceof FatalRequestError) throw e;
      lastErr = new UpstreamError(
        isTimeoutError(e) ? `${name}: request timed out after ${Math.round(budget / 1000)}s` : e instanceof Error ? e.message : String(e),
        undefined,
        { cause: e },
      );
      if (attempt < maxRetries) {
        const delay = backoffDelay(attempt);
        if (delay >= remaining() - MIN_ATTEMPT_MS) break;
        sdkLog().warn(
          { api: name, delayMs: delay, attempt: attempt + 1, maxRetries },
          `${name}: ${lastErr.message}, retry in ${delay}ms (${attempt + 1}/${maxRetries})`,
        );
        await sleep(delay);
      }
    }
  }
  throw lastErr ?? new UpstreamError(`${name}: request exceeded the ${Math.round(deadlineMs / 1000)}s deadline`);
}

/** Read a response body as text, turning a mid-body timeout into a clear error. */
async function readBody(res: Response, name: string): Promise<string> {
  try {
    return await res.text();
  } catch (e) {
    if (isTimeoutError(e)) throw new UpstreamError(`${name}: timed out while reading the response body`, undefined, { cause: e });
    throw e;
  }
}

/** A body that should be JSON and isn't: an HTML error page, a maintenance notice. */
function invalidJson(name: string, status: number, cause: SyntaxError): UpstreamError {
  return new UpstreamError(`${name}: invalid JSON in response (HTTP ${status}): ${cause.message}`, status, { cause });
}

/** Same request, same answer: worth remembering. Auth failures can be fixed by setting a key, so they aren't. */
function isDeterministicRejection(error: unknown): error is UpstreamError {
  return error instanceof UpstreamError && !error.transient && error.status !== 401 && error.status !== 403;
}

/** What a source records about its stored body. */
type StoredResponse = Pick<SourceRecord, "responseBytes" | "responseKey">;

/** Truncate body text to a manageable size for inclusion in error messages. */
function truncateBody(body: string, max = 300): string {
  if (body.length <= max) return body;
  return body.slice(0, max) + `… (truncated, ${body.length} chars total)`;
}

// ─── Client Factory ──────────────────────────────────────────────────

export function createClient(config: ClientConfig): ApiClient {
  const {
    baseUrl, name, auth, defaultHeaders = {},
    cacheTtlMs = 5 * 60 * 1000,
    timeoutMs = 30_000,
    maxRetries: configMaxRetries = 2,
    checkError,
    emptyBodyAsNull = false,
  } = config;
  const deadlineMs = config.deadlineMs ?? Math.max(DEFAULT_DEADLINE_MS, timeoutMs);

  const rl = config.rateLimit ?? { perSecond: 5, burst: 10 };
  const limiter = new TokenBucket(rl.burst, rl.perSecond);
  const cache = new DiskCache(cacheStore, name, cacheTtlMs);

  /** Resolve all env-backed auth params. Returns empty record if none are set. */
  function resolveAuthParams(): Record<string, string> {
    if (!auth) return {};
    const resolved: Record<string, string> = {};
    const entries = Object.entries(auth.envParams);
    for (let i = 0; i < entries.length; i++) {
      const [paramName, envVar] = entries[i];
      const val = process.env[envVar];
      if (!val) continue;
      // Apply prefix to the first entry only (e.g. "Bearer " for Authorization header)
      resolved[paramName] = (i === 0 && auth.prefix ? auth.prefix : "") + val;
    }
    return resolved;
  }

  /** True if all required auth credentials are available in env. */
  function hasAuth(): boolean {
    if (!auth) return false;
    return Object.values(auth.envParams).every((ev) => !!process.env[ev]);
  }

  /**
   * Build the request URL. With `withSecrets: false` the env-backed auth
   * params are left out — that form is used for cache keys so credentials
   * are never written to disk.
   */
  function buildUrl(path: string, params?: Params, opts: { withSecrets?: boolean } = {}): string {
    const withSecrets = opts.withSecrets ?? true;
    const parts: string[] = [];

    // Auth via query param
    if (auth?.type === "query") {
      if (withSecrets) {
        for (const [k, v] of Object.entries(resolveAuthParams())) {
          parts.push(`${k}=${encodeURIComponent(v)}`);
        }
      }
      if (auth.extraParams) {
        for (const [k, v] of Object.entries(auth.extraParams)) parts.push(`${k}=${encodeURIComponent(v)}`);
      }
    }

    // User params — supports string, number, and string[] (repeated keys)
    // Keys are NOT encoded — preserves bracket syntax like page[number], facets[series][]
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        if (v === undefined || v === "") continue;
        if (Array.isArray(v)) {
          for (const item of v) parts.push(`${k}=${encodeURIComponent(String(item))}`);
        } else {
          parts.push(`${k}=${encodeURIComponent(String(v))}`);
        }
      }
    }

    const p = path.startsWith("/") ? path : `/${path}`;
    return parts.length ? `${baseUrl}${p}?${parts.join("&")}` : `${baseUrl}${p}`;
  }

  function buildHeaders(extra?: Record<string, string>): Record<string, string> {
    const h: Record<string, string> = { ...defaultHeaders, ...extra };
    if (auth?.type === "header") {
      Object.assign(h, resolveAuthParams());
    }
    return h;
  }

  /** This client's credential values, as configured now. */
  function secretValues(): string[] {
    return auth ? Object.values(auth.envParams).map(v => process.env[v]?.trim() ?? "").filter(Boolean) : [];
  }

  /**
   * Hands the body to the response sink, if one is registered. Redaction is
   * left to the sink, which runs it after the tool call has its result.
   */
  function storeResponse(url: string, res: Response, body: string): StoredResponse {
    const sink = responseSink();
    if (!sink) return {};
    const responseBytes = Buffer.byteLength(body);
    const secrets = secretValues();
    try {
      const responseKey = sink.capture({
        url,
        fetchedAt: Date.now(),
        contentType: res.headers.get("content-type"),
        bytes: responseBytes,
        body: () => redactSecrets(body, secrets),
      });
      return responseKey ? { responseBytes, responseKey } : { responseBytes };
    } catch (error) {
      sdkLog().warn({ api: name, err: error }, `${name}: the response sink failed: ${(error as Error).message}`);
      return { responseBytes };
    }
  }

  /**
   * Like send(), with this client's credentials removed from any error: some
   * APIs echo the request URL, key included, in their error responses.
   */
  async function request<T>(...args: Parameters<typeof send>): Promise<T> {
    try {
      return await send<T>(...args);
    } catch (error) {
      if (error instanceof Error) error.message = redactSecrets(error.message, secretValues());
      throw error;
    }
  }

  /** Recent deterministic rejections by cache key, oldest first. */
  const rejections = new Map<string, { source: SourceRecord; message: string; status?: number; expires: number }>();
  const rememberRejections = cacheTtlMs > 0;

  function recentRejection(cacheKey: string) {
    const hit = rejections.get(cacheKey);
    if (hit && hit.expires <= Date.now()) rejections.delete(cacheKey);
    return hit && hit.expires > Date.now() ? hit : undefined;
  }

  function rememberRejection(cacheKey: string, source: SourceRecord, message: string, status: number | undefined): void {
    rejections.delete(cacheKey);
    rejections.set(cacheKey, { source, message, status, expires: Date.now() + REJECTION_TTL_MS });
    for (const oldest of rejections.keys()) {
      if (rejections.size <= MAX_REJECTIONS) break;
      rejections.delete(oldest);
    }
  }

  /** The response's data, or the error it carries (HTTP status, invalid JSON, checkError). */
  function responseData(res: Response, body: string, responseType: "json" | "text"): unknown {
    if (!res.ok) {
      // Friendly error for auth failures when no credentials are configured
      if ((res.status === 401 || res.status === 403) && auth && !hasAuth()) {
        const envVars = Object.values(auth.envParams).join(", ");
        throw new MissingCredentialsError(
          `${name}: API key required (HTTP ${res.status}). ` +
          `Set the ${envVars} environment variable(s) in your .env file or MCP config.`,
        );
      }

      throw new UpstreamError(`${name}: HTTP ${res.status} — ${truncateBody(body || res.statusText)}`, res.status);
    }

    if (responseType === "text") return body;

    let data: unknown;
    // DOL returns a bare 204 when a filter matches nothing. With emptyBodyAsNull, treat
    // that, or any successful empty body, as no rows rather than a JSON parse error.
    if (emptyBodyAsNull && (res.status === 204 || body.trim() === "")) {
      data = null;
    } else {
      try {
        data = JSON.parse(body);
      } catch (e) {
        throw invalidJson(name, res.status, e as SyntaxError);
      }
    }

    // Check for API-level errors in body
    const err = checkError?.(data);
    if (err) throw new UpstreamError(`${name}: ${err}`, res.status);
    return data;
  }

  /**
   * @param cacheIdentity - URL and body WITHOUT credentials; identifies the
   *   response in the cache. Public data doesn't vary by API key.
   */
  async function send<T>(
    url: string,
    cacheIdentity: string,
    init?: RequestInit,
    responseType: "json" | "text" = "json",
  ): Promise<T> {
    // Keep response formats and JSON empty-body policies in separate cache entries.
    const cacheResponseType = responseType === "json"
      ? `json:${emptyBodyAsNull ? "empty-as-null" : "strict"}`
      : responseType;
    const cacheKey = `${cacheIdentity}|${cacheResponseType}`;
    // The identity starts with the URL without credentials; that's what sources report.
    const target = { url: cacheIdentity.slice(0, cacheIdentity.indexOf("|")), method: (init?.method === "POST" ? "POST" : "GET") as "GET" | "POST" };
    const cached = await withSpan("cache.get", { "govdata.api": name, "url.full": target.url }, async span => {
      const entry = await cache.get(cacheKey);
      span.setAttribute("govdata.cache.hit", entry !== undefined);
      return entry;
    });
    if (cached !== undefined) {
      recordSource({ ...target, fetchedAt: cached.fetchedAt, cached: true });
      return cached.data as T;
    }

    const rejected = recentRejection(cacheKey);
    if (rejected) {
      recordSource({ ...rejected.source, cached: true });
      throw new UpstreamError(rejected.message, rejected.status);
    }

    const started = Date.now();
    const sent = { count: 0 };
    let status: number | undefined;
    let stored: StoredResponse = {};
    try {
      const res = await fetchRetry(url, init, timeoutMs, limiter, name, configMaxRetries, deadlineMs, sent);
      status = res.status;
      // An error body is only error text: a failure to read it shouldn't hide the HTTP status.
      const body = res.ok ? await readBody(res, name) : await readBody(res, name).catch(() => "");
      stored = storeResponse(target.url, res, body);
      const data = responseData(res, body, responseType);
      const fetchedAt = Date.now();
      withSpan("cache.set", { "govdata.api": name }, () => cache.set(cacheKey, data, fetchedAt));
      recordSource({ ...target, fetchedAt, cached: false, status, attempts: sent.count, durationMs: fetchedAt - started, ...stored });
      return data as T;
    } catch (error) {
      const fetchedAt = Date.now();
      const message = redactSecrets(error instanceof Error ? error.message : String(error), secretValues());
      const source: SourceRecord = {
        ...target, fetchedAt, cached: false, status, attempts: sent.count, durationMs: fetchedAt - started, ...stored,
        error: message.length > MAX_SOURCE_ERROR_LENGTH ? `${message.slice(0, MAX_SOURCE_ERROR_LENGTH)}…` : message,
      };
      recordSource(source);
      if (rememberRejections && isDeterministicRejection(error)) rememberRejection(cacheKey, source, message, error.status);
      throw error;
    }
  }

  return {
    async get<T = unknown>(path: string, params?: Params): Promise<T> {
      const url = buildUrl(path, params);
      const identity = `${buildUrl(path, params, { withSecrets: false })}|`;
      const headers = buildHeaders();
      return request<T>(url, identity, Object.keys(headers).length ? { headers } : undefined);
    },

    async getText(path: string, params?: Params): Promise<string> {
      const url = buildUrl(path, params);
      const identity = `${buildUrl(path, params, { withSecrets: false })}|`;
      const headers = buildHeaders();
      return request<string>(url, identity, Object.keys(headers).length ? { headers } : undefined, "text");
    },

    async post<T = unknown>(
      path: string,
      body?: Record<string, unknown>,
      params?: Params,
    ): Promise<T> {
      const url = buildUrl(path, params);
      const headers = buildHeaders({ "Content-Type": "application/json" });

      // Auth via body (e.g. BLS). extraParams change the response shape, so
      // they stay in the cache identity; the credentials themselves don't.
      const publicBody: Record<string, unknown> = { ...body };
      let finalBody = publicBody;
      if (auth?.type === "body") {
        const resolved = resolveAuthParams();
        if (Object.keys(resolved).length) {
          if (auth.extraParams) Object.assign(publicBody, auth.extraParams);
          finalBody = { ...publicBody, ...resolved };
        }
      }

      const identity = `${buildUrl(path, params, { withSecrets: false })}|${JSON.stringify(publicBody)}`;
      return request<T>(url, identity, {
        method: "POST",
        headers,
        body: JSON.stringify(finalBody),
      });
    },

    clearCache() { cache.clear(); },
  };
}
