import type { NextRequest } from 'next/server';
import { db } from '@/lib/db';
import { resolveApiAuth } from '@/lib/auth/api-auth';
import { prismaRegistryStore } from '@/lib/registry-store';
import { publishVersion } from '@/lib/registry';
import { publishSchema } from '@/lib/validation';
import { apiError, apiJson, errorToResponse } from '@/lib/api/respond';
import { safeJson } from '@/lib/api/request';
import { prismaRateStore, rateLimit, rateLimitHeaders } from '@/lib/ratelimit';
import { withOrg } from '@/lib/tenant-db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Publish a new immutable version of `@org/system`.
 *   POST /api/registry/:org/:system/versions
 * Requires a registry:write token bound to the org. The body is validated by the
 * engine before anything is stored; identical content is a no-op that moves
 * `latest`; reusing a version string with new content is a 409.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ org: string; system: string }> },
) {
  const { org, system } = await params;
  try {
    const auth = await resolveApiAuth(req);
    const orgId = auth.orgId;
    if (auth.kind === 'anonymous' || !orgId) {
      return apiError(401, 'unauthorized', 'Authentication required to publish.');
    }

    const rl = await rateLimit(prismaRateStore(db), `publish:org:${orgId}`, 60, 60_000);
    if (!rl.ok) {
      return apiError(429, 'rate_limited', 'Too many publishes.', undefined, rateLimitHeaders(rl));
    }

    const body = await safeJson(req);
    const parsed = publishSchema.safeParse(body);
    if (!parsed.success) {
      return apiError(
        400,
        'invalid_body',
        'Invalid request body.',
        parsed.error.issues[0]?.message,
      );
    }

    // RLS scoped to the credential's org: inside this transaction the database
    // itself refuses cross-tenant reads/writes, backstopping the service checks.
    const outcome = await withOrg(orgId, (tx) =>
      publishVersion(prismaRegistryStore(tx), {
        orgSlug: org,
        systemSlug: system,
        arrowSource: parsed.data.arrowSource,
        tokens: parsed.data.tokens,
        visibility: parsed.data.visibility,
        auth,
      }),
    );

    return apiJson(outcome, outcome.created ? 201 : 200, rateLimitHeaders(rl));
  } catch (err) {
    return errorToResponse(err);
  }
}
