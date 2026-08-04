/**
 * Fixed-window rate limiter, durable across serverless instances.
 *
 * The window state lives in Postgres (`RateLimitWindow`, one row per bucket,
 * overwritten in place) — no extra infrastructure, and a single atomic upsert
 * per limited request. The accounting logic sits behind a `RateStore` port so
 * it is unit-testable with the in-memory store, which is also the test double.
 *
 * Failure mode: if the store errors, the limiter FAILS OPEN (request allowed,
 * error logged). Rate limiting protects capacity; it must never become the
 * outage. If the database is actually down, the real query right after this
 * will fail anyway.
 */
import type { PrismaClient } from '@prisma/client';

export interface RateLimitResult {
  ok: boolean;
  limit: number;
  remaining: number;
  /** epoch ms when the current window resets */
  resetAt: number;
}

export interface RateStore {
  /**
   * Atomically count a hit on `key`: start a fresh window of `windowMs` if none
   * is active, else increment the active one. Returns the post-increment state.
   */
  bump(key: string, windowMs: number): Promise<{ count: number; resetAt: Date }>;
}

/** Postgres-backed store — one atomic upsert, safe under concurrent instances. */
export function prismaRateStore(db: PrismaClient): RateStore {
  return {
    async bump(key, windowMs) {
      const rows = await db.$queryRaw<Array<{ count: number; resetAt: Date }>>`
        INSERT INTO "RateLimitWindow" ("key", "count", "resetAt")
        VALUES (${key}, 1, now() + make_interval(secs => ${windowMs / 1000}))
        ON CONFLICT ("key") DO UPDATE SET
          "count" = CASE
            WHEN "RateLimitWindow"."resetAt" <= now() THEN 1
            ELSE "RateLimitWindow"."count" + 1
          END,
          "resetAt" = CASE
            WHEN "RateLimitWindow"."resetAt" <= now() THEN EXCLUDED."resetAt"
            ELSE "RateLimitWindow"."resetAt"
          END
        RETURNING "count", "resetAt"`;
      const row = rows[0];
      if (!row) throw new Error('rate-limit upsert returned no row');
      return { count: row.count, resetAt: row.resetAt };
    },
  };
}

/** In-memory store — the unit-test double; mirrors the SQL semantics exactly. */
export function memoryRateStore(now: () => number = Date.now): RateStore {
  const windows = new Map<string, { count: number; resetAt: number }>();
  return {
    async bump(key, windowMs) {
      const t = now();
      const existing = windows.get(key);
      if (!existing || existing.resetAt <= t) {
        const fresh = { count: 1, resetAt: t + windowMs };
        windows.set(key, fresh);
        return { count: fresh.count, resetAt: new Date(fresh.resetAt) };
      }
      existing.count += 1;
      return { count: existing.count, resetAt: new Date(existing.resetAt) };
    },
  };
}

/**
 * @param store  the shared window store (Postgres in routes, memory in tests)
 * @param key    bucket identifier — prefer the org id; fall back to client IP
 * @param limit  max requests per window
 * @param windowMs window length in ms
 */
export async function rateLimit(
  store: RateStore,
  key: string,
  limit: number,
  windowMs: number,
): Promise<RateLimitResult> {
  try {
    const { count, resetAt } = await store.bump(key, windowMs);
    return {
      ok: count <= limit,
      limit,
      remaining: Math.max(0, limit - count),
      resetAt: resetAt.getTime(),
    };
  } catch (err) {
    console.error('[arrow-cloud] rate limiter unavailable — failing open:', err);
    return { ok: true, limit, remaining: limit, resetAt: Date.now() + windowMs };
  }
}

/** Standard headers to surface limit state to clients. */
export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  return {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(Math.ceil(result.resetAt / 1000)),
  };
}
