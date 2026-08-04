'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { requireUser } from '@/lib/auth/session';
import { requireMembership, sessionAuthContext } from '@/lib/tenancy';
import { withOrg } from '@/lib/tenant-db';
import { prismaMembersStore } from '@/lib/members-store';
import {
  acceptInvitation,
  changeMemberRole,
  inviteMember,
  removeMember,
  revokeInvite,
} from '@/lib/members';
import { inviteSchema } from '@/lib/validation';
import type { Role } from '@/lib/registry';

type Result = { ok: true } | { ok: false; error: string };
const ROLES: readonly Role[] = ['owner', 'admin', 'maintainer', 'member'];

function message(err: unknown): string {
  return err instanceof Error ? err.message : 'Something went wrong.';
}

/** Create an email-scoped invite. Returns the one-time accept link to share. */
export async function inviteMemberAction(
  orgSlug: string,
  input: { email: string; role: string },
): Promise<{ ok: true; link: string; email: string } | { ok: false; error: string }> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const parsed = inviteSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }
  try {
    const { token } = await withOrg(org.id, (tx) =>
      inviteMember(prismaMembersStore(tx), {
        orgSlug,
        email: parsed.data.email,
        role: parsed.data.role,
        auth: sessionAuthContext(user.id, org.id, role),
      }),
    );
    revalidatePath(`/dashboard/${orgSlug}/members`);
    return { ok: true, link: `${env.appUrl}/invite/${token}`, email: parsed.data.email };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

export async function changeRoleAction(
  orgSlug: string,
  targetUserId: string,
  role: string,
): Promise<Result> {
  if (!ROLES.includes(role as Role)) return { ok: false, error: 'Invalid role.' };
  const user = await requireUser();
  const { org, role: myRole } = await requireMembership(user.id, orgSlug);
  try {
    await withOrg(org.id, (tx) =>
      changeMemberRole(prismaMembersStore(tx), {
        orgSlug,
        targetUserId,
        role: role as Role,
        auth: sessionAuthContext(user.id, org.id, myRole),
      }),
    );
    revalidatePath(`/dashboard/${orgSlug}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

export async function removeMemberAction(orgSlug: string, targetUserId: string): Promise<Result> {
  const user = await requireUser();
  const { org, role: myRole } = await requireMembership(user.id, orgSlug);
  try {
    await withOrg(org.id, (tx) =>
      removeMember(prismaMembersStore(tx), {
        orgSlug,
        targetUserId,
        auth: sessionAuthContext(user.id, org.id, myRole),
      }),
    );
    revalidatePath(`/dashboard/${orgSlug}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

export async function revokeInviteAction(orgSlug: string, invitationId: string): Promise<Result> {
  const user = await requireUser();
  const { org, role: myRole } = await requireMembership(user.id, orgSlug);
  try {
    await withOrg(org.id, (tx) =>
      revokeInvite(prismaMembersStore(tx), {
        orgSlug,
        invitationId,
        auth: sessionAuthContext(user.id, org.id, myRole),
      }),
    );
    revalidatePath(`/dashboard/${orgSlug}/members`);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: message(err) };
  }
}

/** Accept an invite as the signed-in user, then land in the org. */
export async function acceptInviteAction(
  token: string,
): Promise<{ ok: false; error: string } | undefined> {
  const user = await requireUser();
  let orgSlug: string;
  try {
    // Unscoped by design: the entry credential is the invite token itself and
    // the org is unknown until the (hashed) lookup resolves it. The service's
    // email/expiry/status checks are the control here.
    const res = await acceptInvitation(prismaMembersStore(db), {
      token,
      userId: user.id,
      userEmail: user.email,
    });
    orgSlug = res.orgSlug;
  } catch (err) {
    return { ok: false, error: message(err) };
  }
  revalidatePath(`/dashboard/${orgSlug}`);
  redirect(`/dashboard/${orgSlug}`);
}
