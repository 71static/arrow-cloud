// Verify RLS + durable rate limiting against the LIVE database.
// Run after `npx prisma migrate deploy`:  node scripts/verify-hardening.mjs
// Read-only except for two throwaway orgs and one rate-limit row, all cleaned up.
import { readFileSync } from 'node:fs';
import { PrismaClient } from '@prisma/client';

for (const line of readFileSync(new URL('../.env', import.meta.url), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)="?([^"]*)"?\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const db = new PrismaClient();
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '  ✓' : '  ✗'} ${label}${detail ? ` — ${detail}` : ''}`);
  if (!ok) failures += 1;
};

console.log('\n0. Runtime role cannot bypass RLS');
const me = await db.$queryRaw`
  SELECT current_user AS role, rolbypassrls AS bypass
  FROM pg_roles WHERE rolname = current_user`;
check(
  `connected as "${me[0].role}" without BYPASSRLS`,
  me[0].bypass === false,
  me[0].bypass ? 'this role skips every policy — run scripts/setup-app-role.mjs' : '',
);

console.log('\n1. RLS enabled + forced on every app table');
const rls = await db.$queryRaw`
  SELECT relname, relrowsecurity AS on, relforcerowsecurity AS forced
  FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
  AND relname NOT IN ('_prisma_migrations', 'RateLimitWindow') ORDER BY relname`;
for (const r of rls) check(r.relname, r.on && r.forced, `rls=${r.on} force=${r.forced}`);

console.log('\n2. Data API roles hold zero grants on public tables');
const grants = await db.$queryRaw`
  SELECT count(*)::int AS n FROM information_schema.role_table_grants
  WHERE table_schema = 'public' AND grantee IN ('anon', 'authenticated')`;
check('anon/authenticated grants', grants[0].n === 0, `${grants[0].n} grants`);

console.log('\n3. Tenant isolation under app.current_org_id');
const stamp = Date.now().toString(36);
const orgA = await db.organization.create({
  data: { slug: `rls-a-${stamp}`, name: 'RLS test A' },
});
const orgB = await db.organization.create({
  data: { slug: `rls-b-${stamp}`, name: 'RLS test B' },
});
try {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.current_org_id', ${orgA.id}, true)`;
    const seesA = await tx.organization.findUnique({ where: { id: orgA.id } });
    const seesB = await tx.organization.findUnique({ where: { id: orgB.id } });
    check('scoped to A: sees A', seesA !== null);
    check('scoped to A: cannot see B', seesB === null);
  });
  let writeBlocked = false;
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_org_id', ${orgA.id}, true)`;
      await tx.designSystem.create({
        data: { orgId: orgB.id, slug: 'rls-smuggle', name: 'x' },
      });
    });
  } catch {
    writeBlocked = true;
  }
  check('scoped to A: write into B is rejected by the database', writeBlocked);
  const unscopedSeesBoth = await db.organization.count({
    where: { id: { in: [orgA.id, orgB.id] } },
  });
  check('unscoped (audited paths): both visible', unscopedSeesBoth === 2);
} finally {
  await db.organization.deleteMany({ where: { id: { in: [orgA.id, orgB.id] } } });
}

console.log('\n4. Durable rate limiter (atomic upsert)');
const key = `verify:${stamp}`;
const bump = () => db.$queryRaw`
  INSERT INTO "RateLimitWindow" ("key", "count", "resetAt")
  VALUES (${key}, 1, now() + make_interval(secs => 60))
  ON CONFLICT ("key") DO UPDATE SET
    "count" = CASE WHEN "RateLimitWindow"."resetAt" <= now() THEN 1 ELSE "RateLimitWindow"."count" + 1 END,
    "resetAt" = CASE WHEN "RateLimitWindow"."resetAt" <= now() THEN EXCLUDED."resetAt" ELSE "RateLimitWindow"."resetAt" END
  RETURNING "count"`;
await bump();
await bump();
const third = await bump();
check('three bumps count to 3', third[0].count === 3, `count=${third[0].count}`);
await db.rateLimitWindow.delete({ where: { key } });

await db.$disconnect();
console.log(failures === 0 ? '\nAll hardening checks passed.' : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
