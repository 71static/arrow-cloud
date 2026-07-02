import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { db } from '@/lib/db';
import { formatDate, shortHash } from '@/lib/format';
import { StatusDot } from '@/components/status-dot';
import { ReviewActions } from '@/components/review-actions';

export default async function SystemDetailPage({
  params,
}: {
  params: Promise<{ org: string; system: string }>;
}) {
  const { org: orgSlug, system: systemSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const canReview = roleAtLeast(role, 'admin');

  const system = await db.designSystem.findUnique({
    where: { orgId_slug: { orgId: org.id, slug: systemSlug } },
    include: {
      versions: {
        orderBy: { createdAt: 'desc' },
        include: { createdBy: { select: { name: true, email: true } } },
      },
    },
  });
  if (!system) notFound();

  const latest = system.versions.find((v) => v.isLatest);

  return (
    <div className="space-y-6">
      <div>
        <Link href={`/dashboard/${orgSlug}`} className="text-sm text-muted hover:text-ink">
          ← Systems
        </Link>
        <div className="mt-2 flex items-center gap-3">
          <h2 className="mono text-xl font-semibold">
            @{orgSlug}/{system.slug}
          </h2>
          <span className="pill capitalize">{system.visibility}</span>
        </div>
        <p className="mt-1 text-sm text-muted">{system.name}</p>
      </div>

      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-canvas text-left text-xs uppercase text-muted">
            <tr>
              <th className="px-4 py-2 font-medium">Version</th>
              <th className="px-4 py-2 font-medium">Content hash</th>
              <th className="px-4 py-2 font-medium">Published</th>
              <th className="px-4 py-2 font-medium">By</th>
              <th className="px-4 py-2 font-medium"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {system.versions.map((v) => (
              <tr key={v.id}>
                <td className="mono px-4 py-2">
                  <span className="inline-flex items-center gap-2">
                    <StatusDot status={v.status} /> v{v.version}
                  </span>
                </td>
                <td className="mono px-4 py-2 text-muted">{shortHash(v.contentHash)}</td>
                <td className="px-4 py-2 text-muted">{formatDate(v.createdAt)}</td>
                <td className="px-4 py-2 text-muted">
                  {v.createdBy?.name ?? v.createdBy?.email ?? 'CI token'}
                </td>
                <td className="px-4 py-2">
                  <div className="flex items-center justify-end gap-2">
                    {v.isLatest && (
                      <span className="pill border-accent/30 text-accent">latest</span>
                    )}
                    {v.status === 'rejected' && (
                      <span className="pill capitalize text-rose-600">rejected</span>
                    )}
                    {v.status === 'pending' &&
                      (canReview ? (
                        <ReviewActions orgSlug={orgSlug} versionId={v.id} />
                      ) : (
                        <span className="pill capitalize">pending</span>
                      ))}
                  </div>
                </td>
              </tr>
            ))}
            {system.versions.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-muted">
                  No versions published yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {latest?.compiledContext && (
        <details className="card p-5">
          <summary className="cursor-pointer text-sm font-medium">
            Compiled agent context (v{latest.version})
          </summary>
          <pre className="mono mt-3 overflow-x-auto whitespace-pre-wrap text-xs leading-relaxed text-muted">
            {latest.compiledContext}
          </pre>
        </details>
      )}
    </div>
  );
}
