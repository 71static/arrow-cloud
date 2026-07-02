import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiAuth } from '@/lib/auth/api-auth';
import { prismaRegistryStore } from '@/lib/registry-store';
import { resolveSystem } from '@/lib/registry';
import { apiError, apiJson, errorToResponse } from '@/lib/api/respond';
import { clientIp } from '@/lib/api/request';
import { rateLimit, rateLimitHeaders } from '@/lib/ratelimit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Resolve `@org/system` to a published version.
 *   GET /api/registry/:org/:system?version=latest
 * Public systems need no token; private ones require a registry:read token bound
 * to the org. Sends `ETag: <contentHash>` and honors `If-None-Match` (→ 304) so
 * the CLI can stay offline-fast.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ org: string; system: string }> },
) {
  const { org, system } = await params;
  try {
    const auth = await resolveApiAuth(req);

    const key = auth.orgId ? `resolve:org:${auth.orgId}` : `resolve:ip:${clientIp(req)}`;
    const rl = rateLimit(key, 600, 60_000);
    if (!rl.ok) {
      return apiError(429, 'rate_limited', 'Too many requests.', undefined, rateLimitHeaders(rl));
    }

    const version = req.nextUrl.searchParams.get('version');
    const ifNoneMatch = req.headers.get('if-none-match');

    const outcome = await resolveSystem(prismaRegistryStore(db), {
      orgSlug: org,
      systemSlug: system,
      version,
      ifNoneMatch,
      auth,
    });

    if (outcome.status === 304) {
      return new Response(null, {
        status: 304,
        headers: { ETag: outcome.contentHash, ...rateLimitHeaders(rl) },
      });
    }

    return apiJson(outcome.body, 200, {
      ETag: outcome.contentHash,
      'Cache-Control': 'private, no-cache',
      ...rateLimitHeaders(rl),
    });
  } catch (err) {
    return errorToResponse(err);
  }
}
