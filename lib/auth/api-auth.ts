import 'server-only';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { hashToken, looksLikeToken, parseBearer, type Scope } from '@/lib/auth/tokens';
import { ANONYMOUS, type AuthContext, type Role } from '@/lib/registry';

/**
 * Resolve an incoming request's `Authorization: Bearer <token>` into an
 * `AuthContext`. Unknown, malformed, or revoked tokens degrade to ANONYMOUS
 * (public reads still work; everything else is then rejected downstream). The
 * org binding comes from the token row — the caller can't widen it.
 */
export async function resolveApiAuth(req: Request): Promise<AuthContext> {
  const bearer = parseBearer(req.headers.get('authorization'));
  if (!bearer || !looksLikeToken(bearer)) return ANONYMOUS;

  const tokenHash = hashToken(bearer, env.tokenPepper);
  const token = await db.apiToken.findUnique({ where: { tokenHash } });
  if (!token || token.revokedAt) return ANONYMOUS;

  // Best-effort "last used" touch — never block or fail the request on it.
  void db.apiToken
    .update({ where: { id: token.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);

  // A user-bound token inherits that member's role (for governance checks); a
  // service/CI token (userId null) is authorized purely by its scopes.
  let role: Role | null = null;
  if (token.userId) {
    const membership = await db.membership.findUnique({
      where: { userId_orgId: { userId: token.userId, orgId: token.orgId } },
    });
    role = membership?.role ?? null;
  }

  return {
    kind: 'token',
    userId: token.userId,
    orgId: token.orgId,
    role,
    scopes: token.scopes as Scope[],
  };
}
