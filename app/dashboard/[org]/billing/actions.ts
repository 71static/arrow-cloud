'use server';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { roleAtLeast } from '@/lib/registry';
import { getStripe, stripeConfigured } from '@/lib/stripe';
import { priceIdForPlan } from '@/lib/billing';

export type BillingResult = { url?: string; error?: string };

/** Start a Checkout session to subscribe the org to a paid plan. Admin/owner only. */
export async function startCheckout(
  orgSlug: string,
  plan: 'team' | 'business',
): Promise<BillingResult> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  if (!roleAtLeast(role, 'admin')) return { error: 'Only admins or owners can manage billing.' };
  if (!stripeConfigured()) return { error: 'Billing is not configured in this environment yet.' };

  const price = priceIdForPlan(plan);
  if (!price) return { error: `No Stripe price configured for the ${plan} plan.` };

  const existing = await db.subscription.findUnique({ where: { orgId: org.id } });
  const session = await getStripe().checkout.sessions.create({
    mode: 'subscription',
    line_items: [{ price, quantity: 1 }],
    customer: existing?.stripeCustomerId,
    metadata: { orgId: org.id },
    subscription_data: { metadata: { orgId: org.id } },
    success_url: `${env.appUrl}/dashboard/${orgSlug}/billing?upgraded=1`,
    cancel_url: `${env.appUrl}/dashboard/${orgSlug}/billing`,
    allow_promotion_codes: true,
  });
  return { url: session.url ?? undefined };
}

/** Open the Stripe Customer Portal to manage an existing subscription. */
export async function openPortal(orgSlug: string): Promise<BillingResult> {
  const user = await requireUser();
  const { org, role } = await requireMembership(user.id, orgSlug);
  if (!roleAtLeast(role, 'admin')) return { error: 'Only admins or owners can manage billing.' };
  if (!stripeConfigured()) return { error: 'Billing is not configured in this environment yet.' };

  const sub = await db.subscription.findUnique({ where: { orgId: org.id } });
  if (!sub?.stripeCustomerId) return { error: 'No billing account yet — start a plan first.' };

  const portal = await getStripe().billingPortal.sessions.create({
    customer: sub.stripeCustomerId,
    return_url: `${env.appUrl}/dashboard/${orgSlug}/billing`,
  });
  return { url: portal.url };
}
