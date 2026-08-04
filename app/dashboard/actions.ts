'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { withOrg } from '@/lib/tenant-db';
import { roleAtLeast } from '@/lib/registry';
import { generateToken, hashToken, type Scope } from '@/lib/auth/tokens';
import { createOrgSchema, createTokenSchema } from '@/lib/validation';
import type { ActionState } from './_state';

/** Create an organization; the creator becomes its owner. */
export async function createOrgAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const user = await requireUser();
  const parsed = createOrgSchema.safeParse({
    name: formData.get('name'),
    slug: formData.get('slug'),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }

  const existing = await db.organization.findUnique({ where: { slug: parsed.data.slug } });
  if (existing) {
    return { error: `The handle @${parsed.data.slug} is taken.` };
  }

  await db.organization.create({
    data: {
      slug: parsed.data.slug,
      name: parsed.data.name,
      members: { create: { userId: user.id, role: 'owner' } },
    },
  });

  redirect(`/dashboard/${parsed.data.slug}`);
}

export type CreateTokenResult = { ok: true; token: string } | { ok: false; error: string };

/**
 * Mint an API token. Maintainer+ only. Returns the plaintext exactly once — it's
 * never stored, only its HMAC hash is. Granting registry:write requires the
 * minter to be maintainer+, which they already are.
 */
export async function createTokenAction(
  orgSlug: string,
  input: { name: string; scopes: string[] },
): Promise<CreateTokenResult> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  if (!roleAtLeast(role, 'maintainer')) {
    return { ok: false, error: 'Requires the maintainer role or higher.' };
  }

  const parsed = createTokenSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input.' };
  }

  const plaintext = generateToken();
  await withOrg(org.id, (tx) =>
    tx.apiToken.create({
      data: {
        orgId: org.id,
        userId: user.id,
        name: parsed.data.name,
        tokenHash: hashToken(plaintext, env.tokenPepper),
        scopes: parsed.data.scopes as Scope[],
      },
    }),
  );

  revalidatePath(`/dashboard/${orgSlug}/tokens`);
  return { ok: true, token: plaintext };
}

/** Revoke a token. Maintainer+ only; scoped to the org so you can't revoke another tenant's. */
export async function revokeTokenAction(orgSlug: string, tokenId: string): Promise<void> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  if (!roleAtLeast(role, 'maintainer')) {
    throw new Error('Forbidden');
  }

  await withOrg(org.id, (tx) =>
    tx.apiToken.updateMany({
      where: { id: tokenId, orgId: org.id, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  );

  revalidatePath(`/dashboard/${orgSlug}/tokens`);
}
