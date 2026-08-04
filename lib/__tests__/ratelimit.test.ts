import { describe, expect, it } from 'vitest';
import { memoryRateStore, rateLimit, rateLimitHeaders, type RateStore } from '@/lib/ratelimit';

describe('rateLimit (fixed window)', () => {
  it('counts hits within a window and blocks past the limit', async () => {
    let t = 1_000_000;
    const store = memoryRateStore(() => t);

    const first = await rateLimit(store, 'k', 2, 1000);
    expect(first).toMatchObject({ ok: true, remaining: 1 });

    const second = await rateLimit(store, 'k', 2, 1000);
    expect(second).toMatchObject({ ok: true, remaining: 0 });

    const third = await rateLimit(store, 'k', 2, 1000);
    expect(third.ok).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.resetAt).toBe(1_000_000 + 1000);

    // window expiry starts a fresh count
    t += 1001;
    const fresh = await rateLimit(store, 'k', 2, 1000);
    expect(fresh).toMatchObject({ ok: true, remaining: 1 });
  });

  it('keys are independent buckets', async () => {
    const store = memoryRateStore(() => 0);
    await rateLimit(store, 'a', 1, 1000);
    const other = await rateLimit(store, 'b', 1, 1000);
    expect(other.ok).toBe(true);
  });

  it('fails open when the store errors', async () => {
    const broken: RateStore = {
      async bump() {
        throw new Error('db down');
      },
    };
    const res = await rateLimit(broken, 'k', 5, 1000);
    expect(res.ok).toBe(true);
    expect(res.remaining).toBe(5);
  });

  it('renders standard rate-limit headers', () => {
    const h = rateLimitHeaders({ ok: true, limit: 10, remaining: 9, resetAt: 42_000 });
    expect(h['X-RateLimit-Limit']).toBe('10');
    expect(h['X-RateLimit-Remaining']).toBe('9');
    expect(h['X-RateLimit-Reset']).toBe('42');
  });
});
