export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Liveness probe — no auth, no DB. */
export function GET() {
  return Response.json({ ok: true, service: 'arrow-cloud', version: '0.1.0' });
}
