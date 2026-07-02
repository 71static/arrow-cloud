import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { db } from '@/lib/db';
import { MembersManager, type InviteView, type MemberView } from './members-manager';

export default async function MembersPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const canManage = roleAtLeast(role, 'admin');

  const memberRows = await db.membership.findMany({
    where: { orgId: org.id },
    include: { user: { select: { id: true, name: true, email: true } } },
    orderBy: { createdAt: 'asc' },
  });
  const members: MemberView[] = memberRows.map((m) => ({
    userId: m.userId,
    name: m.user.name,
    email: m.user.email,
    role: m.role,
  }));

  const invites: InviteView[] = canManage
    ? (
        await db.invitation.findMany({
          where: { orgId: org.id, status: 'pending' },
          orderBy: { createdAt: 'desc' },
        })
      ).map((i) => ({
        id: i.id,
        email: i.email,
        role: i.role,
        expiresAt: i.expiresAt.toISOString(),
      }))
    : [];

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        Roles gate what a member can do: owners and admins manage the team, maintainers publish
        versions, members read.
      </p>
      <MembersManager
        orgSlug={orgSlug}
        members={members}
        invites={invites}
        canManage={canManage}
        isOwner={role === 'owner'}
        currentUserId={user.id}
      />
    </div>
  );
}
