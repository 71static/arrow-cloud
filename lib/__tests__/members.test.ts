import { beforeEach, describe, expect, it } from 'vitest';
import {
  acceptInvitation,
  changeMemberRole,
  inviteMember,
  removeMember,
  revokeInvite,
  type AuditEntry,
  type InvitationRow,
  type InvitationWithOrg,
  type MembersStore,
} from '@/lib/members';
import type { AuthContext, OrgRow, Role } from '@/lib/registry';

/* ── in-memory MembersStore ─────────────────────────────────────────────── */

interface StoredInvite extends InvitationRow {
  token: string;
  orgSlug: string;
  orgName: string;
}

function createMemoryMembersStore() {
  const orgs = new Map<string, OrgRow>();
  const users: { id: string; email: string }[] = [];
  const memberships: { userId: string; orgId: string; role: Role }[] = [];
  const invitations: StoredInvite[] = [];
  const audits: AuditEntry[] = [];
  let seq = 0;
  const nextId = (p: string) => `${p}_${++seq}`;
  const toRow = (i: StoredInvite): InvitationRow => ({
    id: i.id,
    orgId: i.orgId,
    email: i.email,
    role: i.role,
    status: i.status,
    createdAt: i.createdAt,
    expiresAt: i.expiresAt,
  });

  function seedOrg(slug: string): OrgRow {
    const org: OrgRow = { id: nextId('org'), slug, plan: 'team', changeReview: false };
    orgs.set(slug, org);
    return org;
  }
  function seedUser(email: string): { id: string; email: string } {
    const u = { id: nextId('user'), email: email.toLowerCase() };
    users.push(u);
    return u;
  }
  function seedMember(userId: string, orgId: string, role: Role) {
    memberships.push({ userId, orgId, role });
  }
  function seedInvite(
    input: Partial<StoredInvite> & { orgId: string; token: string; email: string },
  ) {
    const org = [...orgs.values()].find((o) => o.id === input.orgId);
    const inv: StoredInvite = {
      id: nextId('inv'),
      orgId: input.orgId,
      email: input.email.toLowerCase(),
      role: input.role ?? 'member',
      status: input.status ?? 'pending',
      createdAt: new Date(0),
      expiresAt: input.expiresAt ?? new Date(Date.now() + 60_000),
      token: input.token,
      orgSlug: org?.slug ?? '',
      orgName: org?.slug ?? '',
    };
    invitations.push(inv);
    return inv;
  }

  const store: MembersStore = {
    async findOrg(slug) {
      return orgs.get(slug) ?? null;
    },
    async findMembership(userId, orgId) {
      const m = memberships.find((x) => x.userId === userId && x.orgId === orgId);
      return m ? { userId: m.userId, role: m.role } : null;
    },
    async countOwners(orgId) {
      return memberships.filter((m) => m.orgId === orgId && m.role === 'owner').length;
    },
    async findUserByEmail(email) {
      const u = users.find((x) => x.email === email.toLowerCase());
      return u ? { id: u.id, email: u.email } : null;
    },
    async createMembership(userId, orgId, role) {
      memberships.push({ userId, orgId, role });
    },
    async updateMembershipRole(userId, orgId, role) {
      const m = memberships.find((x) => x.userId === userId && x.orgId === orgId);
      if (m) m.role = role;
    },
    async removeMembership(userId, orgId) {
      const i = memberships.findIndex((x) => x.userId === userId && x.orgId === orgId);
      if (i >= 0) memberships.splice(i, 1);
    },
    async createInvitation(input) {
      return toRow(
        seedInvite({
          orgId: input.orgId,
          email: input.email,
          role: input.role,
          token: input.token,
          expiresAt: input.expiresAt,
        }),
      );
    },
    async findInvitationByToken(token): Promise<InvitationWithOrg | null> {
      const inv = invitations.find((x) => x.token === token);
      return inv ? { ...toRow(inv), orgSlug: inv.orgSlug, orgName: inv.orgName } : null;
    },
    async findInvitationById(id, orgId) {
      const inv = invitations.find((x) => x.id === id && x.orgId === orgId);
      return inv ? toRow(inv) : null;
    },
    async markInvitationAccepted(id) {
      const inv = invitations.find((x) => x.id === id);
      if (inv) inv.status = 'accepted';
    },
    async revokeInvitation(id) {
      const inv = invitations.find((x) => x.id === id);
      if (inv) inv.status = 'revoked';
    },
    async audit(entry) {
      audits.push(entry);
    },
  };

  return {
    store,
    orgs,
    users,
    memberships,
    invitations,
    audits,
    seedOrg,
    seedUser,
    seedMember,
    seedInvite,
  };
}

function session(orgId: string, role: Role, userId = 'actor'): AuthContext {
  return { kind: 'session', userId, orgId, role, scopes: [] };
}
async function expectError(p: Promise<unknown>, status: number, code: string) {
  await expect(p).rejects.toMatchObject({ status, code });
}

/* ── tests ──────────────────────────────────────────────────────────────── */

describe('inviteMember', () => {
  let s: ReturnType<typeof createMemoryMembersStore>;
  let acme: OrgRow;
  beforeEach(() => {
    s = createMemoryMembersStore();
    acme = s.seedOrg('acme');
  });

  it('lets an admin create a pending invite + audit', async () => {
    const out = await inviteMember(s.store, {
      orgSlug: 'acme',
      email: 'New@Acme.com',
      role: 'maintainer',
      auth: session(acme.id, 'admin'),
    });
    expect(out.token).toBeTruthy();
    expect(out.invitation.email).toBe('new@acme.com'); // lowercased
    expect(out.invitation.status).toBe('pending');
    expect(s.audits.at(-1)?.action).toBe('member.invite');
  });

  it('rejects a plain member (needs admin+)', async () => {
    await expectError(
      inviteMember(s.store, {
        orgSlug: 'acme',
        email: 'x@acme.com',
        role: 'member',
        auth: session(acme.id, 'member'),
      }),
      403,
      'insufficient_role',
    );
  });

  it('only an owner can invite an owner', async () => {
    await expectError(
      inviteMember(s.store, {
        orgSlug: 'acme',
        email: 'x@acme.com',
        role: 'owner',
        auth: session(acme.id, 'admin'),
      }),
      403,
      'owner_only',
    );
  });

  it('rejects inviting someone who is already a member', async () => {
    const u = s.seedUser('dev@acme.com');
    s.seedMember(u.id, acme.id, 'member');
    await expectError(
      inviteMember(s.store, {
        orgSlug: 'acme',
        email: 'dev@acme.com',
        role: 'maintainer',
        auth: session(acme.id, 'admin'),
      }),
      409,
      'already_member',
    );
  });

  it('rejects a cross-tenant admin', async () => {
    const other = s.seedOrg('other');
    await expectError(
      inviteMember(s.store, {
        orgSlug: 'acme',
        email: 'x@acme.com',
        role: 'member',
        auth: session(other.id, 'admin'),
      }),
      403,
      'forbidden',
    );
  });
});

describe('acceptInvitation', () => {
  let s: ReturnType<typeof createMemoryMembersStore>;
  let acme: OrgRow;
  beforeEach(() => {
    s = createMemoryMembersStore();
    acme = s.seedOrg('acme');
  });

  it('adds the user at the invited role and marks the invite accepted', async () => {
    const { token } = await inviteMember(s.store, {
      orgSlug: 'acme',
      email: 'new@acme.com',
      role: 'maintainer',
      auth: session(acme.id, 'admin'),
    });
    const res = await acceptInvitation(s.store, {
      token,
      userId: 'u_new',
      userEmail: 'new@acme.com',
    });
    expect(res).toMatchObject({ orgSlug: 'acme', role: 'maintainer', alreadyMember: false });
    expect(s.memberships.find((m) => m.userId === 'u_new')?.role).toBe('maintainer');
    expect(s.invitations[0]?.status).toBe('accepted');
  });

  it('refuses a different email than the invite', async () => {
    s.seedInvite({ orgId: acme.id, email: 'a@acme.com', token: 'tok1' });
    await expectError(
      acceptInvitation(s.store, { token: 'tok1', userId: 'u', userEmail: 'b@acme.com' }),
      403,
      'email_mismatch',
    );
  });

  it('refuses an expired invite', async () => {
    s.seedInvite({
      orgId: acme.id,
      email: 'a@acme.com',
      token: 'tok2',
      expiresAt: new Date(Date.now() - 1000),
    });
    await expectError(
      acceptInvitation(s.store, { token: 'tok2', userId: 'u', userEmail: 'a@acme.com' }),
      410,
      'invite_expired',
    );
  });

  it('refuses an already-used invite', async () => {
    s.seedInvite({ orgId: acme.id, email: 'a@acme.com', token: 'tok3', status: 'accepted' });
    await expectError(
      acceptInvitation(s.store, { token: 'tok3', userId: 'u', userEmail: 'a@acme.com' }),
      409,
      'invite_used',
    );
  });

  it('404s an unknown token', async () => {
    await expectError(
      acceptInvitation(s.store, { token: 'nope', userId: 'u', userEmail: 'a@acme.com' }),
      404,
      'invalid_invite',
    );
  });

  it('is idempotent if the user is already a member', async () => {
    s.seedMember('u_dev', acme.id, 'admin');
    s.seedInvite({ orgId: acme.id, email: 'dev@acme.com', token: 'tok4', role: 'member' });
    const res = await acceptInvitation(s.store, {
      token: 'tok4',
      userId: 'u_dev',
      userEmail: 'dev@acme.com',
    });
    expect(res.alreadyMember).toBe(true);
    expect(res.role).toBe('admin'); // keeps their existing (higher) role
    expect(s.memberships.filter((m) => m.userId === 'u_dev')).toHaveLength(1);
  });
});

describe('changeMemberRole & removeMember', () => {
  let s: ReturnType<typeof createMemoryMembersStore>;
  let acme: OrgRow;
  beforeEach(() => {
    s = createMemoryMembersStore();
    acme = s.seedOrg('acme');
    s.seedMember('owner1', acme.id, 'owner');
    s.seedMember('dev1', acme.id, 'member');
  });

  it('an admin can promote a member', async () => {
    await changeMemberRole(s.store, {
      orgSlug: 'acme',
      targetUserId: 'dev1',
      role: 'maintainer',
      auth: session(acme.id, 'admin'),
    });
    expect(s.memberships.find((m) => m.userId === 'dev1')?.role).toBe('maintainer');
  });

  it('an admin cannot grant the owner role', async () => {
    await expectError(
      changeMemberRole(s.store, {
        orgSlug: 'acme',
        targetUserId: 'dev1',
        role: 'owner',
        auth: session(acme.id, 'admin'),
      }),
      403,
      'owner_only',
    );
  });

  it('cannot demote the last owner', async () => {
    await expectError(
      changeMemberRole(s.store, {
        orgSlug: 'acme',
        targetUserId: 'owner1',
        role: 'admin',
        auth: session(acme.id, 'owner', 'owner1'),
      }),
      409,
      'last_owner',
    );
  });

  it('cannot remove the last owner', async () => {
    await expectError(
      removeMember(s.store, {
        orgSlug: 'acme',
        targetUserId: 'owner1',
        auth: session(acme.id, 'owner', 'owner1'),
      }),
      409,
      'last_owner',
    );
  });

  it('an admin cannot remove an owner', async () => {
    await expectError(
      removeMember(s.store, {
        orgSlug: 'acme',
        targetUserId: 'owner1',
        auth: session(acme.id, 'admin'),
      }),
      403,
      'owner_only',
    );
  });

  it('an admin removes a member', async () => {
    await removeMember(s.store, {
      orgSlug: 'acme',
      targetUserId: 'dev1',
      auth: session(acme.id, 'admin'),
    });
    expect(s.memberships.find((m) => m.userId === 'dev1')).toBeUndefined();
  });
});

describe('revokeInvite', () => {
  it('an admin revokes a pending invite', async () => {
    const s = createMemoryMembersStore();
    const acme = s.seedOrg('acme');
    const inv = s.seedInvite({ orgId: acme.id, email: 'a@acme.com', token: 'tokx' });
    await revokeInvite(s.store, {
      orgSlug: 'acme',
      invitationId: inv.id,
      auth: session(acme.id, 'admin'),
    });
    expect(s.invitations[0]?.status).toBe('revoked');
  });
});
