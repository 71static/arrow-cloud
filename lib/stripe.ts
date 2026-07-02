import 'server-only';
import Stripe from 'stripe';
import { env } from '@/lib/env';

let client: Stripe | null = null;

/** Lazy Stripe client. Throws if Stripe isn't configured (Phase 5). */
export function getStripe(): Stripe {
  const key = env.stripe.secretKey;
  if (!key) {
    throw new Error('Stripe is not configured (STRIPE_SECRET_KEY missing).');
  }
  client ??= new Stripe(key);
  return client;
}

export function stripeConfigured(): boolean {
  return Boolean(env.stripe.secretKey && env.stripe.webhookSecret);
}
