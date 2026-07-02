/**
 * Team management — members, roles, and email-scoped invitations.
 *
 * Same pattern as the registry: all authorization lives here behind a
 * `MembersStore` port so it's unit-testable without a database. Invite tokens
 * are plaintext at this layer; the Prisma adapter hashes them before storage and
 * on lookup (the pepper never reaches the service).
 *
 * Invariants:
 *  - member management is admin+; only an owner can grant/revoke the owner role;
 *  - an organization must always keep at least one owner;
 *  - an invite is bound to an email and can only be accepted by that email.
 */
import { randomBytes } from 'node:crypto';
import {
  type AuthContext,
  type OrgRow,
  RegistryError,
  type Role,
  roleAtLeast,
} from '@/lib/registry';

export type InviteStatus = 'pending' | 'accepted' | 'revoked';

/** Invite links live for 7 days. */
export const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export interface MemberRow {
  userId: string;
  role: Role;
  name: string | null;
  email: string;
  createdAt: Date;
}

export interface InvitationRow {
  id: string;
  orgId: string;
  email: string;
  role: Role;
  status: InviteStatus;
  createdAt: Date;
  expiresAt: Date;
}

export interface InvitationWithOrg extends InvitationRow {
  orgSlug: string;
  orgName: string;
}

export interface AuditEntry {
  orgId: string;
  actorId: string | null;
  action: string;
  target?: string;
  meta?: unknown;
}

export interface MembersStore {
  findOrg(slug: string): Promise<OrgRow | null>;
  findMembership(userId: string, orgId: string): Promise<{ userId: string; role: Role } | null>;
  countOwners(orgId: string): Promise<number>;
  findUserByEmail(email: string): Promise<{ id: string; email: string } | null>;
  createMembership(userId: string, orgId: string, role: Role): Promise<void>;
  updateMembershipRole(userId: string, orgId: string, role: Role): Promise<void>;
  removeMembership(userId: string, orgId: string): Promise<void>;
  createInvitation(input: {
    orgId: string;
    email: string;
    role: Role;
    token: string; // plaintext; the adapter hashes before storing
    invitedById: string | null;
    expiresAt: Date;
  }): Promise<InvitationRow>;
  findInvitationByToken(token: string): Promise<InvitationWithOrg | null>;
  findInvitationById(id: string, orgId: string): Promise<InvitationRow | null>;
  markInvitationAccepted(id: string): Promise<void>;
  revokeInvitation(id: string): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
}

function requireAdmin(auth: AuthContext, org: OrgRow): void {
  if (auth.orgId !== org.id) {
    throw new RegistryError(403, 'forbidden', 'Not scoped to this organization.');
  }
  if (!roleAtLeast(auth.role, 'admin')) {
    throw new RegistryError(403, 'insufficient_role', 'Requires the admin role or higher.');
  }
}

async function requireOrg(store: MembersStore, slug: string): Promise<OrgRow> {
  const org = await store.findOrg(slug);
  if (!org) throw new RegistryError(404, 'org_not_found', 'Organization not found.');
  return org;
}

/* ─────────────────────────────── invite ─────────────────────────────────── */

export async function inviteMember(
  store: MembersStore,
  args: { orgSlug: string; email: string; role: Role; auth: AuthContext },
): Promise<{ token: string; invitation: InvitationRow }> {
  const org = await requireOrg(store, args.orgSlug);
  requireAdmin(args.auth, org);

  if (args.role === 'owner' && args.auth.role !== 'owner') {
    throw new RegistryError(403, 'owner_only', 'Only an owner can invite another owner.');
  }

  const email = args.email.trim().toLowerCase();
  const existingUser = await store.findUserByEmail(email);
  if (existingUser) {
    const membership = await store.findMembership(existingUser.id, org.id);
    if (membership) {
      throw new RegistryError(409, 'already_member', 'That person is already a member.');
    }
  }

  const token = randomBytes(24).toString('base64url');
  const invitation = await store.createInvitation({
    orgId: org.id,
    email,
    role: args.role,
    token,
    invitedById: args.auth.userId,
    expiresAt: new Date(Date.now() + INVITE_TTL_MS),
  });
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'member.invite',
    target: email,
    meta: { role: args.role },
  });
  return { token, invitation };
}

/* ─────────────────────────────── accept ─────────────────────────────────── */

export async function acceptInvitation(
  store: MembersStore,
  args: { token: string; userId: string; userEmail: string },
): Promise<{ orgSlug: string; role: Role; alreadyMember: boolean }> {
  const inv = await store.findInvitationByToken(args.token);
  if (!inv) throw new RegistryError(404, 'invalid_invite', 'This invite link is invalid.');
  if (inv.status !== 'pending') {
    throw new RegistryError(409, 'invite_used', 'This invite has already been used or revoked.');
  }
  if (inv.expiresAt.getTime() < Date.now()) {
    throw new RegistryError(410, 'invite_expired', 'This invite has expired.');
  }
  if (inv.email.toLowerCase() !== args.userEmail.trim().toLowerCase()) {
    throw new RegistryError(403, 'email_mismatch', `This invite is for ${inv.email}.`);
  }

  const existing = await store.findMembership(args.userId, inv.orgId);
  if (existing) {
    await store.markInvitationAccepted(inv.id);
    return { orgSlug: inv.orgSlug, role: existing.role, alreadyMember: true };
  }

  await store.createMembership(args.userId, inv.orgId, inv.role);
  await store.markInvitationAccepted(inv.id);
  await store.audit({
    orgId: inv.orgId,
    actorId: args.userId,
    action: 'member.join',
    target: args.userEmail,
    meta: { role: inv.role },
  });
  return { orgSlug: inv.orgSlug, role: inv.role, alreadyMember: false };
}

/* ──────────────────────────── role & removal ────────────────────────────── */

export async function changeMemberRole(
  store: MembersStore,
  args: { orgSlug: string; targetUserId: string; role: Role; auth: AuthContext },
): Promise<void> {
  const org = await requireOrg(store, args.orgSlug);
  requireAdmin(args.auth, org);

  const target = await store.findMembership(args.targetUserId, org.id);
  if (!target) throw new RegistryError(404, 'not_member', 'That person is not a member.');

  if ((target.role === 'owner' || args.role === 'owner') && args.auth.role !== 'owner') {
    throw new RegistryError(403, 'owner_only', 'Only an owner can change owner roles.');
  }
  if (target.role === 'owner' && args.role !== 'owner' && (await store.countOwners(org.id)) <= 1) {
    throw new RegistryError(409, 'last_owner', 'An organization must keep at least one owner.');
  }
  if (target.role === args.role) return; // no-op

  await store.updateMembershipRole(args.targetUserId, org.id, args.role);
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'member.role_change',
    target: args.targetUserId,
    meta: { from: target.role, to: args.role },
  });
}

export async function removeMember(
  store: MembersStore,
  args: { orgSlug: string; targetUserId: string; auth: AuthContext },
): Promise<void> {
  const org = await requireOrg(store, args.orgSlug);
  requireAdmin(args.auth, org);

  const target = await store.findMembership(args.targetUserId, org.id);
  if (!target) throw new RegistryError(404, 'not_member', 'That person is not a member.');

  if (target.role === 'owner' && args.auth.role !== 'owner') {
    throw new RegistryError(403, 'owner_only', 'Only an owner can remove an owner.');
  }
  if (target.role === 'owner' && (await store.countOwners(org.id)) <= 1) {
    throw new RegistryError(409, 'last_owner', 'An organization must keep at least one owner.');
  }

  await store.removeMembership(args.targetUserId, org.id);
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'member.remove',
    target: args.targetUserId,
    meta: { role: target.role },
  });
}

export async function revokeInvite(
  store: MembersStore,
  args: { orgSlug: string; invitationId: string; auth: AuthContext },
): Promise<void> {
  const org = await requireOrg(store, args.orgSlug);
  requireAdmin(args.auth, org);

  const inv = await store.findInvitationById(args.invitationId, org.id);
  if (!inv) throw new RegistryError(404, 'invite_not_found', 'Invite not found.');
  if (inv.status !== 'pending') return; // already accepted/revoked

  await store.revokeInvitation(inv.id);
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'invite.revoke',
    target: inv.email,
  });
}
