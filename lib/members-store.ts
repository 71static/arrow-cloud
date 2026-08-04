import 'server-only';
import { Prisma, type Invitation } from '@prisma/client';
import { env } from '@/lib/env';
import { hashToken } from '@/lib/auth/tokens';
import type { Db } from '@/lib/tenant-db';
import type { InvitationRow, MembersStore } from '@/lib/members';

function mapInvitation(i: Invitation): InvitationRow {
  return {
    id: i.id,
    orgId: i.orgId,
    email: i.email,
    role: i.role,
    status: i.status,
    createdAt: i.createdAt,
    expiresAt: i.expiresAt,
  };
}

/** Adapt a Prisma client (or a `withOrg` transaction) to the `MembersStore` port. */
export function prismaMembersStore(db: Db): MembersStore {
  return {
    async findOrg(slug) {
      const org = await db.organization.findUnique({ where: { slug } });
      return org
        ? { id: org.id, slug: org.slug, plan: org.plan, changeReview: org.changeReview }
        : null;
    },
    async findMembership(userId, orgId) {
      const m = await db.membership.findUnique({ where: { userId_orgId: { userId, orgId } } });
      return m ? { userId: m.userId, role: m.role } : null;
    },
    async countOwners(orgId) {
      return db.membership.count({ where: { orgId, role: 'owner' } });
    },
    async findUserByEmail(email) {
      const u = await db.user.findUnique({ where: { email } });
      return u ? { id: u.id, email: u.email } : null;
    },
    async createMembership(userId, orgId, role) {
      await db.membership.create({ data: { userId, orgId, role } });
    },
    async updateMembershipRole(userId, orgId, role) {
      await db.membership.update({ where: { userId_orgId: { userId, orgId } }, data: { role } });
    },
    async removeMembership(userId, orgId) {
      await db.membership.delete({ where: { userId_orgId: { userId, orgId } } });
    },
    async createInvitation(input) {
      const inv = await db.invitation.create({
        data: {
          orgId: input.orgId,
          email: input.email,
          role: input.role,
          tokenHash: hashToken(input.token, env.tokenPepper),
          invitedById: input.invitedById,
          expiresAt: input.expiresAt,
        },
      });
      return mapInvitation(inv);
    },
    async findInvitationByToken(token) {
      const inv = await db.invitation.findUnique({
        where: { tokenHash: hashToken(token, env.tokenPepper) },
        include: { org: { select: { slug: true, name: true } } },
      });
      return inv ? { ...mapInvitation(inv), orgSlug: inv.org.slug, orgName: inv.org.name } : null;
    },
    async findInvitationById(id, orgId) {
      const inv = await db.invitation.findFirst({ where: { id, orgId } });
      return inv ? mapInvitation(inv) : null;
    },
    async markInvitationAccepted(id) {
      await db.invitation.update({
        where: { id },
        data: { status: 'accepted', acceptedAt: new Date() },
      });
    },
    async revokeInvitation(id) {
      await db.invitation.update({ where: { id }, data: { status: 'revoked' } });
    },
    async audit(entry) {
      await db.auditLog.create({
        data: {
          orgId: entry.orgId,
          actorId: entry.actorId,
          action: entry.action,
          target: entry.target,
          meta: (entry.meta ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    },
  };
}
