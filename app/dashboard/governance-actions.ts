'use server';
import { revalidatePath } from 'next/cache';
import { requireUser } from '@/lib/auth/session';
import { requireMembership, sessionAuthContext } from '@/lib/tenancy';
import { withOrg } from '@/lib/tenant-db';
import { approveVersion, rejectVersion, roleAtLeast } from '@/lib/registry';
import { prismaRegistryStore } from '@/lib/registry-store';
import { planAllows } from '@/lib/billing';

export type ReviewResult = { ok: true } | { ok: false; error: string };

async function review(
  orgSlug: string,
  versionId: string,
  op: typeof approveVersion,
): Promise<ReviewResult> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  const auth = sessionAuthContext(user.id, org.id, role);
  try {
    await withOrg(org.id, (tx) => op(prismaRegistryStore(tx), { orgSlug, versionId, auth }));
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Something went wrong.' };
  }
  revalidatePath(`/dashboard/${orgSlug}/review`);
  revalidatePath(`/dashboard/${orgSlug}`);
  return { ok: true };
}

/** Approve a pending version → publish it and make it latest. Admin+ only. */
export async function approveChange(orgSlug: string, versionId: string): Promise<ReviewResult> {
  return review(orgSlug, versionId, approveVersion);
}

/** Reject a pending version → mark it rejected. Admin+ only. */
export async function rejectChange(orgSlug: string, versionId: string): Promise<ReviewResult> {
  return review(orgSlug, versionId, rejectVersion);
}

export type ToggleResult = { ok: true; changeReview: boolean } | { ok: false; error: string };

/** Turn change review on/off for the org. Admin+; enabling requires Business+. */
export async function setChangeReview(orgSlug: string, enabled: boolean): Promise<ToggleResult> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  if (!roleAtLeast(role, 'admin')) {
    return { ok: false, error: 'Requires the admin role or higher.' };
  }
  if (enabled && !planAllows(org.plan, 'governance')) {
    return { ok: false, error: 'Change review requires the Business plan.' };
  }
  await withOrg(org.id, (tx) =>
    tx.organization.update({ where: { id: org.id }, data: { changeReview: enabled } }),
  );
  revalidatePath(`/dashboard/${orgSlug}/settings`);
  revalidatePath(`/dashboard/${orgSlug}`);
  return { ok: true, changeReview: enabled };
}
