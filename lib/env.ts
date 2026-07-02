import 'server-only';

/**
 * Typed, lazily-validated access to environment variables. Reads happen at call
 * time (not import time) so the app boots even with a partial `.env`, and a
 * missing secret fails loudly only on the path that needs it.
 */

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optional(name: string): string | undefined {
  return process.env[name] || undefined;
}

export const env = {
  appUrl: process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000',

  get databaseUrl(): string {
    return required('DATABASE_URL');
  },
  get tokenPepper(): string {
    return required('ARROW_TOKEN_PEPPER');
  },

  supabase: {
    get url(): string {
      return required('NEXT_PUBLIC_SUPABASE_URL');
    },
    get anonKey(): string {
      return required('NEXT_PUBLIC_SUPABASE_ANON_KEY');
    },
    get serviceRoleKey(): string {
      return required('SUPABASE_SERVICE_ROLE_KEY');
    },
  },

  stripe: {
    get secretKey(): string | undefined {
      return optional('STRIPE_SECRET_KEY');
    },
    get webhookSecret(): string | undefined {
      return optional('STRIPE_WEBHOOK_SECRET');
    },
    teamPriceId: optional('NEXT_PUBLIC_STRIPE_TEAM_PRICE_ID'),
    businessPriceId: optional('NEXT_PUBLIC_STRIPE_BUSINESS_PRICE_ID'),
  },
} as const;
