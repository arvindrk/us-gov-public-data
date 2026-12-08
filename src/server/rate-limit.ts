/**
 * Per-caller request limits for the public HTTP server.
 *
 * Every caller shares this server's API keys, and some upstream quotas are
 * small (BLS allows 500 requests a day), so one caller must not be able to use
 * them up. Each caller gets a per-minute allowance that refills continuously
 * and a daily cap that resets at midnight UTC.
 *
 * Unlike the client's TokenBucket, which makes requests wait their turn, this
 * answers at once: a caller over the limit is told when to retry.
 */

export interface RateLimits {
  perMinute: number;
  perDay: number;
}

export const DEFAULT_RATE_LIMITS: RateLimits = { perMinute: 60, perDay: 2000 };

export type RateDecision =
  | { allowed: true }
  | { allowed: false; limit: "minute" | "day"; retryAfterSeconds: number };

interface CallerUsage {
  tokens: number;
  refilledAt: number;
  day: string;
  dayCount: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Callers are forgotten once their entry could no longer limit them. */
const SWEEP_EVERY_MS = 10 * 60 * 1000;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

function positiveInt(raw: string | undefined, fallback: number): number {
  const n = Number(raw?.trim());
  return raw?.trim() && Number.isInteger(n) && n > 0 ? n : fallback;
}

/** MCP_RATE_LIMIT_PER_MINUTE and MCP_RATE_LIMIT_PER_DAY, or the defaults when unset or invalid. */
export function rateLimitsFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimits {
  return {
    perMinute: positiveInt(env.MCP_RATE_LIMIT_PER_MINUTE, DEFAULT_RATE_LIMITS.perMinute),
    perDay: positiveInt(env.MCP_RATE_LIMIT_PER_DAY, DEFAULT_RATE_LIMITS.perDay),
  };
}

export class CallerRateLimiter {
  private readonly callers = new Map<string, CallerUsage>();
  private sweptAt: number;

  constructor(private readonly limits: RateLimits, private readonly now: () => number = Date.now) {
    this.sweptAt = now();
  }

  /** Counts one request for `key` when it is allowed. */
  check(key: string): RateDecision {
    const now = this.now();
    this.sweep(now);
    const day = utcDay(now);
    const perSecond = this.limits.perMinute / 60;
    const usage = this.callers.get(key) ?? { tokens: this.limits.perMinute, refilledAt: now, day, dayCount: 0 };
    this.callers.set(key, usage);

    usage.tokens = Math.min(this.limits.perMinute, usage.tokens + ((now - usage.refilledAt) / 1000) * perSecond);
    usage.refilledAt = now;
    if (usage.day !== day) {
      usage.day = day;
      usage.dayCount = 0;
    }

    if (usage.dayCount >= this.limits.perDay) {
      const nextDay = Date.parse(`${day}T00:00:00Z`) + DAY_MS;
      return { allowed: false, limit: "day", retryAfterSeconds: Math.ceil((nextDay - now) / 1000) };
    }
    if (usage.tokens < 1) {
      return { allowed: false, limit: "minute", retryAfterSeconds: Math.ceil((1 - usage.tokens) / perSecond) };
    }
    usage.tokens -= 1;
    usage.dayCount += 1;
    return { allowed: true };
  }

  /** Number of callers being tracked. */
  get size(): number {
    return this.callers.size;
  }

  /** Drops callers from earlier days whose allowance has fully refilled. */
  private sweep(now: number): void {
    if (now - this.sweptAt < SWEEP_EVERY_MS) return;
    this.sweptAt = now;
    const today = utcDay(now);
    const refillMs = 60_000;
    for (const [key, usage] of this.callers) {
      if (usage.day !== today && now - usage.refilledAt >= refillMs) this.callers.delete(key);
    }
  }
}
