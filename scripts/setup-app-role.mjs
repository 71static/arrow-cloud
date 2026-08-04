// One-time (re-runnable) environment setup: create the least-privilege runtime
// role. On Supabase, `postgres` carries BYPASSRLS, so an app connecting as
// postgres silently skips every RLS policy — the runtime must connect as a role
// WITHOUT that attribute for row-level security to bind.
//
//   node scripts/setup-app-role.mjs
//
// Connects as postgres (DIRECT_URL), creates/updates role `arrow_app` with a
// fresh random password (NOBYPASSRLS, no DDL), grants table CRUD, and rewrites
// DATABASE_URL in .env to connect as arrow_app. DIRECT_URL stays postgres —
// migrations need the owner. Mirror the new DATABASE_URL wherever the app is
// deployed. Re-running rotates the password.
import { readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { PrismaClient } from '@prisma/client';

const envPath = new URL('../.env', import.meta.url);
const envText = readFileSync(envPath, 'utf8');
for (const line of envText.split('\n')) {
  const m = line.match(/^([A-Z_]+)="?([^"]*)"?\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}

const direct = process.env.DIRECT_URL;
const runtime = process.env.DATABASE_URL;
if (!direct || !runtime) throw new Error('.env must define DIRECT_URL and DATABASE_URL');

const admin = new PrismaClient({ datasources: { db: { url: direct } } });
const password = randomBytes(24).toString('hex');

const who = await admin.$queryRaw`SELECT current_user`;
console.log(`connected for setup as: ${who[0].current_user}`);

await admin.$executeRawUnsafe(`
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'arrow_app') THEN
    CREATE ROLE arrow_app LOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE NOREPLICATION;
  END IF;
END $$`);
// Parameterized ALTER isn't supported for DDL; the password is hex, safe to inline.
await admin.$executeRawUnsafe(`ALTER ROLE arrow_app LOGIN NOBYPASSRLS PASSWORD '${password}'`);
await admin.$executeRawUnsafe(`GRANT USAGE ON SCHEMA public TO arrow_app`);
await admin.$executeRawUnsafe(
  `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO arrow_app`,
);
await admin.$executeRawUnsafe(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO arrow_app`);
// Future tables created by postgres migrations stay usable by the app.
await admin.$executeRawUnsafe(
  `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO arrow_app`,
);
await admin.$executeRawUnsafe(
  `ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO arrow_app`,
);
await admin.$disconnect();

// Rewrite DATABASE_URL: same host/port/db/params, arrow_app credentials.
const url = new URL(runtime);
const tenant = url.username.includes('.') ? `.${url.username.split('.').slice(1).join('.')}` : '';
url.username = `arrow_app${tenant}`;
url.password = password;
const nextEnv = envText.replace(/^DATABASE_URL=.*$/m, `DATABASE_URL="${url.toString()}"`);
if (nextEnv === envText) throw new Error('could not find DATABASE_URL line in .env');
writeFileSync(envPath, nextEnv);

const masked = `${url.protocol}//${url.username}:••••@${url.host}${url.pathname}${url.search}`;
console.log(`role arrow_app ready (NOBYPASSRLS); .env DATABASE_URL now → ${masked}`);
console.log('mirror this DATABASE_URL in your deploy env (Vercel); DIRECT_URL is unchanged.');
