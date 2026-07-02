import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { db } from '@/lib/db';
import { StatusDot } from '@/components/status-dot';
import { ReviewActions } from '@/components/review-actions';
import { shortHash, timeAgo } from '@/lib/format';

export default async function ReviewPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const canReview = roleAtLeast(role, 'admin');

  const pending = await db.systemVersion.findMany({
    where: { status: 'pending', system: { orgId: org.id } },
    orderBy: { createdAt: 'desc' },
    include: {
      system: { select: { slug: true } },
      createdBy: { select: { name: true, email: true } },
    },
  });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Review</h2>
          <p className="text-sm text-muted">Publishes waiting for approval before they go live.</p>
        </div>
        {!org.changeReview && (
          <Link href={`/dashboard/${orgSlug}/settings`} className="text-sm text-accent">
            Change review is off →
          </Link>
        )}
      </div>

      {pending.length === 0 ? (
        <div className="card grid place-items-center px-6 py-16 text-center">
          <StatusDot status="published" className="mb-3 h-3 w-3" />
          <p className="font-medium">All caught up</p>
          <p className="mt-1 text-sm text-muted">No changes are waiting for review.</p>
        </div>
      ) : (
        <div className="card divide-y divide-line">
          {pending.map((v) => (
            <div key={v.id} className="flex items-center gap-3 px-4 py-3 hover:bg-canvas">
              <StatusDot status="pending" />
              <div className="min-w-0 flex-1">
                <Link
                  href={`/dashboard/${orgSlug}/systems/${v.system.slug}`}
                  className="mono text-sm font-medium hover:text-accent"
                >
                  @{orgSlug}/{v.system.slug}
                  <span className="text-muted"> · v{v.version}</span>
                </Link>
                <div className="mt-0.5 truncate text-xs text-muted">
                  {shortHash(v.contentHash)} ·{' '}
                  {v.createdBy?.name ?? v.createdBy?.email ?? 'CI token'} · {timeAgo(v.createdAt)}
                </div>
              </div>
              {canReview ? (
                <ReviewActions orgSlug={orgSlug} versionId={v.id} />
              ) : (
                <span className="pill">pending</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
