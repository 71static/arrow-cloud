import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { db } from '@/lib/db';
import { PLAN_FEATURES } from '@/lib/billing';
import { stripeConfigured } from '@/lib/stripe';
import { formatDate } from '@/lib/format';
import { BillingButtons } from './billing-buttons';

const FEATURE_LABELS: Record<string, string> = {
  privateRegistries: 'Private registries',
  analytics: 'Drift analytics',
  governance: 'Governance & change review',
  sso: 'SSO / SAML',
  multipleSystems: 'Multiple systems',
};

export default async function BillingPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);

  const sub = await db.subscription.findUnique({ where: { orgId: org.id } });
  const canManage = roleAtLeast(role, 'admin');
  const features = PLAN_FEATURES[org.plan];
  const configured = stripeConfigured();

  return (
    <div className="max-w-2xl space-y-6">
      <div className="card p-5">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm text-muted">Current plan</div>
            <div className="mt-1 text-2xl font-semibold capitalize">{org.plan}</div>
          </div>
          {sub?.status && <span className="pill capitalize">{sub.status}</span>}
        </div>
        {sub?.currentPeriodEnd && (
          <p className="mt-2 text-sm text-muted">Renews {formatDate(sub.currentPeriodEnd)}</p>
        )}
        <ul className="mt-4 grid gap-1 text-sm sm:grid-cols-2">
          {Object.entries(FEATURE_LABELS).map(([key, label]) => {
            const on = features[key as keyof typeof features] === true;
            return (
              <li key={key} className={on ? 'text-ink' : 'text-muted/60'}>
                {on ? '✓' : '–'} {label}
              </li>
            );
          })}
        </ul>
      </div>

      {canManage ? (
        <div className="space-y-3">
          <BillingButtons orgSlug={orgSlug} hasSubscription={Boolean(sub?.stripeCustomerId)} />
          {!configured && (
            <p className="text-sm text-muted">
              Billing isn&rsquo;t configured in this environment. Set{' '}
              <span className="mono">STRIPE_SECRET_KEY</span>,{' '}
              <span className="mono">STRIPE_WEBHOOK_SECRET</span>, and the price ids to enable
              checkout.
            </p>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">Only admins or owners can change the plan.</p>
      )}
    </div>
  );
}
