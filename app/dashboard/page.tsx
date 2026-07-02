import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { listMemberships } from '@/lib/tenancy';
import { CreateOrgForm } from './create-org-form';

export default async function DashboardHome() {
  const user = await requireUser();
  const memberships = await listMemberships(user.id);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Organizations</h1>
        <p className="mt-1 text-sm text-muted">
          An organization owns design systems, members, and tokens.
        </p>
      </div>

      {memberships.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2">
          {memberships.map(({ org, role }) => (
            <Link
              key={org.id}
              href={`/dashboard/${org.slug}`}
              className="card p-5 hover:border-accent"
            >
              <div className="flex items-center justify-between">
                <span className="font-medium">{org.name}</span>
                <span className="pill capitalize">{role}</span>
              </div>
              <div className="mt-1 text-sm text-muted">@{org.slug}</div>
              <div className="mt-3 pill capitalize">{org.plan} plan</div>
            </Link>
          ))}
        </div>
      )}

      <div className="max-w-md">
        <h2 className="mb-3 text-sm font-medium text-muted">
          {memberships.length > 0 ? 'Create another' : 'Create your first organization'}
        </h2>
        <CreateOrgForm />
      </div>
    </div>
  );
}
