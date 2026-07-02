import type Stripe from 'stripe';
import { db } from '@/lib/db';
import { env } from '@/lib/env';
import { getStripe, stripeConfigured } from '@/lib/stripe';
import { planForPriceId } from '@/lib/billing';
import type { Plan } from '@/lib/registry';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe webhook → keep `Subscription` + `Organization.plan` in sync.
 * Verifies the signature against the raw body. Phase 5: returns 501 until Stripe
 * is configured. The Checkout-creation side (which stamps metadata.orgId) lives
 * in app/dashboard/[org]/billing/actions.ts.
 */
export async function POST(req: Request) {
  if (!stripeConfigured()) {
    return new Response('Stripe not configured', { status: 501 });
  }
  const signature = req.headers.get('stripe-signature');
  if (!signature) return new Response('Missing signature', { status: 400 });

  const raw = await req.text();
  let event: Stripe.Event;
  try {
    event = getStripe().webhooks.constructEvent(raw, signature, env.stripe.webhookSecret as string);
  } catch {
    return new Response('Invalid signature', { status: 400 });
  }

  try {
    await handleEvent(event);
  } catch (err) {
    console.error('[stripe] webhook handler error:', err);
    return new Response('Handler error', { status: 500 });
  }
  return new Response('ok', { status: 200 });
}

async function handleEvent(event: Stripe.Event): Promise<void> {
  switch (event.type) {
    case 'checkout.session.completed': {
      const session = event.data.object as Stripe.Checkout.Session;
      const orgId = session.metadata?.orgId;
      if (session.subscription && orgId) {
        const sub = await getStripe().subscriptions.retrieve(String(session.subscription));
        await syncSubscription(sub, orgId);
      }
      break;
    }
    case 'customer.subscription.updated':
    case 'customer.subscription.deleted': {
      await syncSubscription(event.data.object as Stripe.Subscription);
      break;
    }
    default:
      break; // ignore the rest
  }
}

type SubWithPeriod = Stripe.Subscription & { current_period_end?: number };

async function syncSubscription(sub: Stripe.Subscription, orgIdHint?: string): Promise<void> {
  const item = sub.items.data[0];
  const active = sub.status === 'active' || sub.status === 'trialing';
  const plan: Plan = active ? planForPriceId(item?.price.id) : 'free';

  const existing = await db.subscription.findFirst({ where: { stripeSubscriptionId: sub.id } });
  const orgId = existing?.orgId ?? orgIdHint;
  if (!orgId) return; // can't attribute this subscription to an org

  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer.id;
  const periodEndSec = (sub as SubWithPeriod).current_period_end;
  const currentPeriodEnd = periodEndSec ? new Date(periodEndSec * 1000) : null;
  const seats = item?.quantity ?? 5;

  await db.subscription.upsert({
    where: { orgId },
    create: {
      orgId,
      stripeCustomerId: customerId,
      stripeSubscriptionId: sub.id,
      status: sub.status,
      plan,
      seats,
      currentPeriodEnd,
    },
    update: { stripeSubscriptionId: sub.id, status: sub.status, plan, seats, currentPeriodEnd },
  });

  await db.organization.update({ where: { id: orgId }, data: { plan } });
}
