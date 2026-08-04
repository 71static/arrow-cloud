import 'server-only';
import { Prisma, type PrismaClient } from '@prisma/client';
import { db } from '@/lib/db';

/**
 * Request-scoped tenancy for Postgres RLS.
 *
 * The RLS policies (migration `enable_rls`) are "strict when scoped, open when
 * unscoped": with `app.current_org_id` set, every tenant table is hard-limited
 * to that org at the database level; with it unset, the app-level scoping is
 * the control (needed for the legitimate cross-tenant entry points: token
 * lookup by hash, public registry reads, invite acceptance, webhooks).
 *
 * `withOrg` runs `fn` inside one transaction with the GUC set for that
 * transaction only (`set_config(..., true)`) — safe under Supavisor
 * transaction pooling, where a session-scoped SET would leak across requests.
 * Wrap every code path where the target org is established from the credential;
 * inside it, a query that forgets its `orgId` filter can no longer read or
 * write another tenant's rows.
 */

/** A Prisma client or an open transaction — what the store adapters accept. */
export type Db = PrismaClient | Prisma.TransactionClient;

/** Run `fn` atomically: reuse an open transaction, or start one. */
export async function atomic<T>(
  dbOrTx: Db,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  if ('$transaction' in dbOrTx) return dbOrTx.$transaction(fn);
  return fn(dbOrTx);
}

/** Run `fn` in a transaction with RLS scoped to `orgId`. */
export async function withOrg<T>(
  orgId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>,
): Promise<T> {
  return db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_org_id', ${orgId}, true)`;
    return fn(tx);
  });
}
