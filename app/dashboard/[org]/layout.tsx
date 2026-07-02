import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { db } from '@/lib/db';
import { OrgNav } from '@/components/org-nav';

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ org: string }>;
}) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);

  const pendingCount = await db.systemVersion.count({
    where: { status: 'pending', system: { orgId: org.id } },
  });

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
          <div className="mt-1 text-sm text-muted">@{org.slug}</div>
        </div>
        <div className="flex items-center gap-2">
          <span className="pill capitalize">{org.plan} plan</span>
          <span className="pill capitalize">{role}</span>
        </div>
      </div>
      <div className="mt-5">
        <OrgNav orgSlug={orgSlug} pendingCount={pendingCount} />
      </div>
      <div className="mt-6">{children}</div>
    </div>
  );
}
