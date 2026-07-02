import type { Plan } from '@/lib/registry';

/** What each tier unlocks. Drives both UI and server-side gating. */
export interface PlanFeatures {
  privateRegistries: boolean;
  analytics: boolean;
  governance: boolean;
  sso: boolean;
  multipleSystems: boolean;
  includedSeats: number;
}

export const PLAN_FEATURES: Record<Plan, PlanFeatures> = {
  free: {
    privateRegistries: false,
    analytics: false,
    governance: false,
    sso: false,
    multipleSystems: false,
    includedSeats: 1,
  },
  team: {
    privateRegistries: true,
    analytics: true,
    governance: false,
    sso: false,
    multipleSystems: false,
    includedSeats: 5,
  },
  business: {
    privateRegistries: true,
    analytics: true,
    governance: true,
    sso: true,
    multipleSystems: true,
    includedSeats: 20,
  },
  enterprise: {
    privateRegistries: true,
    analytics: true,
    governance: true,
    sso: true,
    multipleSystems: true,
    includedSeats: Number.MAX_SAFE_INTEGER,
  },
};

export function planAllows(
  plan: Plan,
  feature: keyof Omit<PlanFeatures, 'includedSeats'>,
): boolean {
  return PLAN_FEATURES[plan][feature];
}

/** Map a Stripe price id back to a plan (env-configured). Defaults to free. */
export function planForPriceId(priceId: string | null | undefined): Plan {
  if (!priceId) return 'free';
  if (priceId === process.env.NEXT_PUBLIC_STRIPE_TEAM_PRICE_ID) return 'team';
  if (priceId === process.env.NEXT_PUBLIC_STRIPE_BUSINESS_PRICE_ID) return 'business';
  return 'free';
}

/** Map a plan to its configured Stripe price id (for Checkout). */
export function priceIdForPlan(plan: Plan): string | undefined {
  if (plan === 'team') return process.env.NEXT_PUBLIC_STRIPE_TEAM_PRICE_ID;
  if (plan === 'business') return process.env.NEXT_PUBLIC_STRIPE_BUSINESS_PRICE_ID;
  return undefined;
}
