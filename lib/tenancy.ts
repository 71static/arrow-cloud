import 'server-only';
import { notFound } from 'next/navigation';
import { db } from '@/lib/db';
import { type AuthContext, type Plan, type Role } from '@/lib/registry';

export interface OrgMembership {
  org: { id: string; slug: string; name: string; plan: Plan; changeReview: boolean };
  role: Role;
}

/** Every org the user belongs to, newest first. */
export async function listMemberships(userId: string): Promise<OrgMembership[]> {
  const rows = await db.membership.findMany({
    where: { userId },
    include: { org: true },
    orderBy: { createdAt: 'desc' },
  });
  return rows.map((m) => ({
    org: {
      id: m.org.id,
      slug: m.org.slug,
      name: m.org.name,
      plan: m.org.plan,
      changeReview: m.org.changeReview,
    },
    role: m.role,
  }));
}

/**
 * Load the user's membership in `orgSlug`, or 404 if they aren't a member. This
 * is the tenant gate for every dashboard page: a non-member can't even learn the
 * org exists.
 */
export async function requireMembership(userId: string, orgSlug: string): Promise<OrgMembership> {
  const org = await db.organization.findUnique({ where: { slug: orgSlug } });
  if (!org) notFound();
  const membership = await db.membership.findUnique({
    where: { userId_orgId: { userId, orgId: org.id } },
  });
  if (!membership) notFound();
  return {
    org: {
      id: org.id,
      slug: org.slug,
      name: org.name,
      plan: org.plan,
      changeReview: org.changeReview,
    },
    role: membership.role,
  };
}

/** Build a session-derived AuthContext for calling the registry service. */
export function sessionAuthContext(userId: string, orgId: string, role: Role): AuthContext {
  return { kind: 'session', userId, orgId, role, scopes: [] };
}
