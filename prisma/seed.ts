/**
 * Dev seed — a public `@demo/web` system + a token, so you can exercise the
 * registry locally. Self-contained (mirrors lib/arrow/engine + lib/auth/tokens)
 * so it runs under Node type-stripping without module-resolution fuss.
 *
 *   ARROW_TOKEN_PEPPER=dev-pepper npx prisma db seed
 */
import { PrismaClient } from '@prisma/client';
import { createHash, createHmac, randomBytes } from 'node:crypto';

const db = new PrismaClient();
const pepper = process.env.ARROW_TOKEN_PEPPER ?? 'dev-pepper';

const SOURCE = `arrow "Web" v1
color:
  action -> {color.blue.60} : "primary actions"
space: 0 4 8 16 24 32
type: 12 14 16 20 24 32
rule no-raw-color: "no hex literals in UI"
component Button:
  variants primary secondary ghost
  never "<button>"
`;
const TOKENS: Record<string, string> = { 'color.blue.60': '#2b6cff' };

function canonical(tokens: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(tokens).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
}
function contentHash(source: string, tokens: Record<string, string>): string {
  const h = createHash('sha256');
  h.update(source, 'utf8');
  h.update(' ', 'utf8');
  h.update(JSON.stringify(canonical(tokens)), 'utf8');
  return `sha256-${h.digest('hex')}`;
}

async function main() {
  const user = await db.user.upsert({
    where: { email: 'demo@arrow71.dev' },
    update: {},
    create: { id: 'demo-user', email: 'demo@arrow71.dev', name: 'Demo User' },
  });

  const org = await db.organization.upsert({
    where: { slug: 'demo' },
    update: {},
    create: {
      slug: 'demo',
      name: 'Demo Org',
      plan: 'team',
      members: { create: { userId: user.id, role: 'owner' } },
    },
  });

  const system = await db.designSystem.upsert({
    where: { orgId_slug: { orgId: org.id, slug: 'web' } },
    update: {},
    create: { orgId: org.id, slug: 'web', name: 'Web', visibility: 'public' },
  });

  await db.systemVersion.upsert({
    where: { systemId_version: { systemId: system.id, version: '1' } },
    update: {},
    create: {
      systemId: system.id,
      version: '1',
      contentHash: contentHash(SOURCE, canonical(TOKENS)),
      arrowSource: SOURCE,
      tokens: canonical(TOKENS),
      status: 'published',
      isLatest: true,
      createdById: user.id,
    },
  });

  const token = `arrow_${randomBytes(32).toString('base64url')}`;
  await db.apiToken.create({
    data: {
      orgId: org.id,
      userId: user.id,
      name: 'seed-token',
      tokenHash: createHmac('sha256', pepper).update(token).digest('hex'),
      scopes: ['registry:read', 'registry:write', 'ingest:write'],
    },
  });

  console.log('\nSeeded @demo/web (public).');
  console.log('Token (save it — shown once):', token);
  console.log('Try:  curl localhost:3000/api/registry/demo/web\n');
}

main()
  .then(() => db.$disconnect())
  .catch(async (err) => {
    console.error(err);
    await db.$disconnect();
    process.exit(1);
  });
