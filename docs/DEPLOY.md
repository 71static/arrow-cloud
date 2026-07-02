# Deploying Arrow Cloud

One Vercel project + the existing Supabase project (`arrow71`) + Stripe. Everything below is config, not code.

## 1. Vercel

- Import the repo (private), framework Next.js, build command `npm run build` (runs `prisma generate` first — already wired).
- **Env vars** (copy names from `.env.example`):
  - `DATABASE_URL` — Supabase **transaction pooler** (`…pooler.supabase.com:6543/postgres?pgbouncer=true`) for serverless.
  - `DIRECT_URL` — session pooler on `:5432` (migrations; the direct `db.<ref>` host is IPv6-only).
  - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `ARROW_TOKEN_PEPPER` — `openssl rand -hex 32`. **Rotating it invalidates every issued token.**
  - `NEXT_PUBLIC_APP_URL` — `https://cloud.arrow71.dev` (or the chosen host)
  - `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, price ids per `.env.example`
- Domain: point `cloud.arrow71.dev` (or `arrow71.dev`) at the project. The OSS CLI defaults to `https://arrow71.dev` (`DEFAULT_HOST` in `packages/cli/src/cloud.ts`) — host and default must match, or users pass `--host`.

## 2. Supabase

- Auth → enable the **GitHub** provider; add `${NEXT_PUBLIC_APP_URL}/auth/callback` to the redirect allowlist.
- Migrations are already applied (three). For future changes: `npx prisma migrate deploy` against `DIRECT_URL`.
- Optional defense-in-depth: apply `prisma/rls.sql` once the app runs as a non-bypass role (see the file header — requires the per-request `app.current_org_id` GUC).

## 3. Stripe

- Create the Team/Business products + prices; put the price ids in env.
- Webhook endpoint: `https://<host>/api/stripe/webhook` with the events listed in `lib/stripe.ts`; copy the signing secret to `STRIPE_WEBHOOK_SECRET`.
- Use test keys until launch day; the billing page degrades gracefully without them.

## 4. Before real traffic

- [ ] Swap the in-memory rate limiter for Upstash Redis (`lib/ratelimit.ts` — call sites don't change).
- [ ] Turn on Vercel log drains / error alerting.
- [ ] Run the smoke loop against prod: `arrow login --host https://<host>` → `arrow publish` → `arrow check` with `{ "system": "@org/system" }` → drift tab shows the run.
- [ ] Point `arrow71.dev`'s `/arrow` marketing page CTAs at the dashboard signup.

## Smoke test (copy-paste)

```bash
export ARROW_HOST=https://<host> ARROW_TOKEN=arrow_…   # token from the dashboard
arrow publish --to @<org>/web --system design.arrow
echo '{ "system": "@<org>/web" }' > arrow.config.json
arrow check "src/**/*.{tsx,jsx,css}"                    # violations + a run on the Drift tab
```
