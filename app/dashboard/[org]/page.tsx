import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { db } from '@/lib/db';
import { shortHash } from '@/lib/format';

export default async function OrgSystemsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org } = await requireMembership(user.id, orgSlug);

  const systems = await db.designSystem.findMany({
    where: { orgId: org.id },
    orderBy: { createdAt: 'desc' },
    include: { versions: { where: { isLatest: true }, take: 1 } },
  });

  return (
    <div className="space-y-8">
      {systems.length > 0 ? (
        <div className="card divide-y divide-line">
          {systems.map((s) => {
            const latest = s.versions[0];
            return (
              <Link
                key={s.id}
                href={`/dashboard/${orgSlug}/systems/${s.slug}`}
                className="flex items-center justify-between px-5 py-4 hover:bg-canvas"
              >
                <div>
                  <div className="font-medium">
                    @{orgSlug}/{s.slug}
                  </div>
                  <div className="mt-0.5 text-sm text-muted">{s.name}</div>
                </div>
                <div className="flex items-center gap-3 text-sm">
                  <span className="pill capitalize">{s.visibility}</span>
                  {latest ? (
                    <span className="mono text-muted">
                      v{latest.version} · {shortHash(latest.contentHash)}
                    </span>
                  ) : (
                    <span className="text-muted">no versions</span>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      ) : (
        <div className="card p-6 text-sm text-muted">
          No systems yet. Publish your first one with the CLI below.
        </div>
      )}

      <div className="card p-5">
        <h2 className="font-semibold">Publish a system</h2>
        <p className="mt-1 text-sm text-muted">
          Point <span className="mono">arrow.config.json</span> at this org and publish.
          You&rsquo;ll need a token with <span className="mono">registry:write</span> from the{' '}
          <Link href={`/dashboard/${orgSlug}/tokens`} className="text-accent">
            Tokens
          </Link>{' '}
          tab.
        </p>
        <pre className="card mono mt-4 overflow-x-auto bg-canvas p-4 text-sm leading-relaxed">
          {`# in your repo
export ARROW_TOKEN=arrow_…

arrow publish --system design.arrow   # → @${orgSlug}/<name from the .arrow header>

# then reference it from any repo:
#   arrow.config.json → { "system": "@${orgSlug}/web" }`}
        </pre>
      </div>
    </div>
  );
}
