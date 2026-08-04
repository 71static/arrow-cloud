# Arrow Cloud — implementation status

The blueprint in `ARCHITECTURE.md` is now **runnable, typed, and tested code**. This converts the design into a working app so the eventual launch is de-risked — it is **not** a launch. The Phase-3 demand gate (≥3 inbound "can I pay for hosting/sharing?" signals) still governs going live; see `README.md`.

Stack as chosen: **Next.js 15 (App Router) · Supabase Postgres + Supabase Auth (GitHub) · Prisma 6 · Stripe · `@arrow71/core` reused server-side.**

## What's built (mapped to the build sequence)

| Step                                                                           | Status         | Where                                                                                                                  |
| ------------------------------------------------------------------------------ | -------------- | ---------------------------------------------------------------------------------------------------------------------- |
| 1 · Foundation (Next app, GitHub auth, Prisma, orgs + memberships, create-org) | ✅             | `app/`, `lib/auth/`, `lib/tenancy.ts`, `prisma/`                                                                       |
| 2 · Registry MVP (publish / resolve, tokens, remote-mode contract)             | ✅ server side | `lib/registry.ts`, `app/api/registry/...`                                                                              |
| 3 · Analytics (counts-only `POST /api/ingest` + the drift dashboard)           | ✅             | `lib/ingest.ts`, `app/api/ingest/`, `lib/analytics.ts` (pure) + `lib/analytics-store.ts`, `app/dashboard/[org]/drift/` |
| 4 · Governance (roles, audit log, change-review approval)                      | ✅             | `lib/registry.ts`, `app/dashboard/governance-actions.ts`, `app/dashboard/[org]/review/`, `.../settings/`               |
| 4b · Team management (members, roles, email-scoped invites)                    | ✅             | `lib/members.ts`, `app/dashboard/members-actions.ts`, `app/dashboard/[org]/members/`, `app/invite/[token]/`            |
| 5 · Billing (Checkout, Portal, webhooks, plan gating)                          | ✅ scaffold    | `lib/billing.ts`, `lib/stripe.ts`, `app/api/stripe/webhook/`, `app/dashboard/[org]/billing/`                           |
| 6 · Business polish (SSO, multi-system, support)                               | ⏳             | —                                                                                                                      |

**Charge-money MVP (1 + 2 + 5) is structurally complete.** The registry wedge is the part that's fully implemented and tested.

## Team management (members & invitations)

An org starts as a party of one; this makes it a team. Manage under **Members** (admin+).

- **Invite** by email → a one-time, email-scoped link (`/invite/<token>`); the token is HMAC-hashed at rest, expires in 7 days, and only the invited email can accept it (they sign in with GitHub, land in the org).
- **Roles** — owner › admin › maintainer › member. Only an owner can grant/revoke owner; an org always keeps ≥1 owner (last-owner removal/demotion is blocked); admins can't remove an owner. Every action writes an `AuditLog`.
- All rules are unit-tested behind a `MembersStore` port in `lib/__tests__/members.test.ts` (invite authz, email/expiry/used-invite guards, last-owner protection, idempotent accept).

## Live environment

The schema is deployed to the Supabase project **`arrow71`** (three migrations applied). Prisma connects through the **Supavisor session pooler** (`aws-1-us-east-2.pooler.supabase.com:5432`) — the direct `db.<ref>` host is IPv6-only and unreachable on IPv4 networks. For a serverless deploy, point `DATABASE_URL` at the transaction pooler (`:6543` + `?pgbouncer=true`) and keep `DIRECT_URL` on `:5432`.

## Architecture notes

- **Hexagonal service core.** `lib/registry.ts` and `lib/ingest.ts` hold all authorization/visibility/versioning logic behind small `RegistryStore` / `IngestStore` **ports**. The Prisma-backed adapters (`lib/registry-store.ts`, `lib/ingest-store.ts`) are the only DB-aware code. This is why the security surface is unit-testable without a database.
- **Engine reuse.** `lib/arrow/engine.ts` is a thin adapter over `@arrow71/core` (`parse`, `compileContext`, `flattenTokens`). No engine logic is reimplemented — it only validates, canonicalizes tokens, computes `contentHash`, and pre-compiles context.
- **Two auth paths, one service.** CLI/CI uses hashed API tokens (`lib/auth/api-auth.ts`); the dashboard uses Supabase sessions (`lib/auth/session.ts`, `lib/tenancy.ts`). Both produce an `AuthContext` the service consumes identically.

## Security properties (enforced + tested)

- **Tenant isolation** — every lookup is scoped by `orgId` from the credential, never the request body/path. A private system returns the same **404** to other tenants as a missing one (no existence leak).
- **RLS, active** — migration `enable_rls` enables + **forces** row-level security on every app table, "strict when scoped, open when unscoped": code paths whose target org comes from the credential run inside `withOrg(orgId, tx => …)` (`lib/tenant-db.ts`), which sets `app.current_org_id` for that transaction only (pooler-safe) — inside it the **database itself** refuses cross-tenant reads/writes, even if a query forgets its `orgId` filter. Unscoped paths (token lookup by hash, public registry resolve, invite acceptance, Stripe webhook, session bootstrap) are the audited exceptions where app-level scoping is the control. Supabase's Data API roles (`anon`/`authenticated`) are fully revoked from app tables — the app talks to Postgres via Prisma only. Verify against the live DB with `node scripts/verify-hardening.mjs`.
- **Least-privilege runtime role** — on Supabase, `postgres` carries `BYPASSRLS`, which would skip every policy. The runtime therefore connects as **`arrow_app`** (LOGIN, `NOBYPASSRLS`, table CRUD only, no DDL), created per environment by `node scripts/setup-app-role.mjs` — the script also rotates the password and rewrites `DATABASE_URL` in `.env`, so no secret touches git. `DIRECT_URL` stays `postgres`: migrations need the owner. Mirror `DATABASE_URL` in the deploy environment.
- **Token hygiene** — tokens are `HMAC-SHA256(pepper, token)` at rest (never plaintext), scoped, revocable, shown once.
- **Validation before storage** — `arrowSource` is parsed by the engine before any write; malformed input is `422`.
- **Immutable versions** — reusing a version string with new content is `409`; identical content is a no-op that moves `latest`.
- **Analytics privacy** — `/api/ingest` accepts counts + rule ids + repo/commit metadata only; the schema strips unknown keys and `recordCheckRun` clamps/allowlists. Org comes from the token.
- **Rate limiting, durable** — fixed windows stored in Postgres (`RateLimitWindow`, one atomic upsert per limited request), shared across serverless instances; fails open if the store errors (limiting protects capacity, it must not become the outage). Unit-tested against the in-memory store double.
- **Billing gate** — free orgs can publish only **public** systems; private registries require Team+ (`402 plan_required`).

Tests: **85 passing** (`npm test`) across `lib/__tests__/` — tokens, engine adapter, the full registry auth/visibility/versioning matrix, members/invitations, the billing gate, ingest privacy, and rate-limit accounting. `npm run typecheck` and `npm run build` are clean.

## Run it locally

```bash
cp .env.example .env            # fill in Supabase + DATABASE_URL + ARROW_TOKEN_PEPPER
npm install
node scripts/setup-app-role.mjs # least-privilege runtime role; rewrites DATABASE_URL in .env
npx prisma migrate deploy       # applies all migrations, incl. enable_rls + app_role_policies
node scripts/verify-hardening.mjs   # proves role, RLS isolation + limiter against the live DB
ARROW_TOKEN_PEPPER=dev-pepper npx prisma db seed   # creates @demo/web + prints a token
npm run dev
```

Supabase setup: create a project, enable the **GitHub** auth provider, and add `${NEXT_PUBLIC_APP_URL}/auth/callback` as a redirect URL. Put the project URL + anon key + service-role key in `.env`. Generate the pepper with `openssl rand -hex 32`.

### API quickstart

```bash
# resolve a public system (no token)
curl localhost:3000/api/registry/demo/web

# publish (needs a registry:write token)
curl -X POST localhost:3000/api/registry/demo/web/versions \
  -H "Authorization: Bearer arrow_…" -H 'Content-Type: application/json' \
  -d '{"arrowSource":"arrow \"Web\" v2\nspace: 0 4 8 16\n","tokens":{}}'

# analytics (needs ingest:write)
curl -X POST localhost:3000/api/ingest \
  -H "Authorization: Bearer arrow_…" -H 'Content-Type: application/json' \
  -d '{"repo":"acme/web","filesScanned":214,"errorCount":3,"rules":{"no-raw-color":2}}'
```

## Change review (governance) — how it works

Toggle it per-org under **Settings** (admin+, Business plan). When on:

- a publish lands as a **`pending`** version and does **not** move `latest` — the last approved version keeps serving (resolve never returns `pending`/`rejected`);
- pending changes surface in the **Review** tab (with a count badge in the nav) and inline on the system page;
- an **admin+** approves (→ `published` + becomes `latest`) or rejects (→ `rejected`, kept for the audit trail); every action writes an `AuditLog` (`system.submit` / `system.approve` / `system.reject`);
- all branches are unit-tested in `lib/__tests__/registry.test.ts` (approve/reject authz, non-pending guard, cross-tenant guard, resolve-still-serves-approved).

## What's intentionally not done yet

- **SSO/SAML (WorkOS), multiple systems, SCIM** — Business/Enterprise, Phase 6.
- **OSS client changes** — the additive `arrow login` / `arrow publish` / remote `loadSystem()` / fire-and-forget ingest live in the **public** `arrow` repo per `docs/registry-protocol.md`; not part of this private repo.

## Known notes

- The build prints a benign `process.version is not supported in the Edge Runtime` warning from `@supabase/supabase-js` (pulled into middleware). It does not fail the build; Supabase's SSR client runs fine in middleware.
