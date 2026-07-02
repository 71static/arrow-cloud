/**
 * Minimal fixed-window rate limiter.
 *
 * In-memory and therefore per-instance — fine for a single Vercel function
 * region and a sane default backstop, but NOT a global limit across serverless
 * instances. Swap the store for Upstash Redis (`@upstash/ratelimit`) before this
 * carries real publish/ingest traffic. The call sites don't change; only the
 * `RateLimitStore` behind `rateLimit()` does.
 */

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** epoch ms when the current window resets */
  resetAt: number;
}

interface Window {
  count: number;
  resetAt: number;
}

const store = new Map<string, Window>();

/**
 * @param key     bucket identifier — prefer the token id; fall back to client IP.
 * @param limit   max requests per window
 * @param windowMs window length in ms
 * @param now     injectable clock for tests
 */
export function rateLimit(
  key: string,
  limit: number,
  windowMs: number,
  now: number = Date.now(),
): RateLimitResult {
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    store.set(key, { count: 1, resetAt });
    return { ok: true, limit, remaining: limit - 1, resetAt };
  }

  existing.count += 1;
  const remaining = Math.max(0, limit - existing.count);
  return { ok: existing.count <= limit, limit, remaining, resetAt: existing.resetAt };
}

/** Test/maintenance helper — drop all windows. */
export function _resetRateLimiter(): void {
  store.clear();
}

/** Standard headers to surface limit state to clients. */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}
