import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { planAllows } from '@/lib/billing';
import { ChangeReviewToggle } from '@/components/change-review-toggle';

export default async function SettingsPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const canManage = roleAtLeast(role, 'admin');
  const governanceAvailable = planAllows(org.plan, 'governance');

  return (
    <div className="max-w-2xl space-y-6">
      <div className="card p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-semibold">Change review</h2>
            <p className="mt-1 text-sm text-muted">
              When on, publishing a new version creates a <span className="mono">pending</span>{' '}
              change that an admin must approve before it becomes{' '}
              <span className="mono">latest</span>. The last approved version keeps serving in the
              meantime.
            </p>
          </div>
          <ChangeReviewToggle
            orgSlug={orgSlug}
            initial={org.changeReview}
            disabled={!canManage || !governanceAvailable}
          />
        </div>
        {!governanceAvailable && (
          <p className="mt-3 text-sm text-muted">
            Requires the Business plan.{' '}
            <Link href={`/dashboard/${orgSlug}/billing`} className="text-accent">
              Upgrade →
            </Link>
          </p>
        )}
        {!canManage && (
          <p className="mt-3 text-sm text-muted">Only admins or owners can change this.</p>
        )}
      </div>
    </div>
  );
}
