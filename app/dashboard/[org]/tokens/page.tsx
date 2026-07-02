import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { db } from '@/lib/db';
import { TokenManager, type TokenView } from './token-manager';

export default async function TokensPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);

  const rows = await db.apiToken.findMany({
    where: { orgId: org.id },
    orderBy: [{ revokedAt: 'asc' }, { createdAt: 'desc' }],
    // Never select tokenHash.
    select: {
      id: true,
      name: true,
      scopes: true,
      lastUsedAt: true,
      createdAt: true,
      revokedAt: true,
      userId: true,
    },
  });

  const tokens: TokenView[] = rows.map((t) => ({
    id: t.id,
    name: t.name,
    scopes: t.scopes,
    lastUsedAt: t.lastUsedAt?.toISOString() ?? null,
    createdAt: t.createdAt.toISOString(),
    revokedAt: t.revokedAt?.toISOString() ?? null,
    isService: t.userId === null,
  }));

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Tokens authenticate the CLI and CI against this org&rsquo;s registry. Hashed at rest, shown
        once, revocable.
      </p>
      <TokenManager orgSlug={orgSlug} tokens={tokens} canManage={roleAtLeast(role, 'maintainer')} />
    </div>
  );
}
