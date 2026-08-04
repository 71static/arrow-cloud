import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiAuth } from '@/lib/auth/api-auth';
import { prismaIngestStore } from '@/lib/ingest-store';
import { recordCheckRun } from '@/lib/ingest';
import { ingestSchema } from '@/lib/validation';
import { apiError, apiJson, errorToResponse } from '@/lib/api/respond';
import { safeJson } from '@/lib/api/request';
import { prismaRateStore, rateLimit, rateLimitHeaders } from '@/lib/ratelimit';
import { withOrg } from '@/lib/tenant-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Record an `arrow check` run for the drift dashboard.
 *   POST /api/ingest   (scope ingest:write)
 * Privacy: counts + rule ids + repo/commit metadata only — enforced by the
 * schema (strips unknown keys) and `recordCheckRun` (clamps + allowlists).
 * The org is taken from the token, never the body.
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await resolveApiAuth(req);
    const orgId = auth.orgId;
    if (auth.kind !== 'token' || !orgId) {
      return apiError(401, 'unauthorized', 'Analytics requires a token.');
    }

    const rl = await rateLimit(prismaRateStore(db), `ingest:org:${orgId}`, 120, 60_000);
    if (!rl.ok) {
      return apiError(429, 'rate_limited', 'Too many ingests.', undefined, rateLimitHeaders(rl));
    }

    const body = await safeJson(req);
    const parsed = ingestSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return apiError(400, 'invalid_body', 'Invalid analytics payload.');
    }

    // RLS scoped to the token's org — the insert cannot land in another tenant.
    await withOrg(orgId, (tx) =>
      recordCheckRun(prismaIngestStore(tx), { auth, payload: parsed.data }),
    );
    return apiJson({}, 202, rateLimitHeaders(rl));
  } catch (err) {
    return errorToResponse(err);
  }
}
