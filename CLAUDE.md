# CLAUDE.md — building Arrow Cloud

Orientation for Claude Code building the **proprietary hosted layer** for Arrow. This is the commercial half of the open-core line. **Private — never push to the public `71static/arrow` repo.**

## Read these first

- `README.md` — what this is + the demand gate.
- `ARCHITECTURE.md` — stack decision, the four surfaces, tenancy/security, billing, **build sequence**.
- `prisma/schema.prisma` — the multi-tenant data model.
- `docs/registry-protocol.md` — the client↔cloud contract (and the small CLI changes needed in the OSS repo).

## The gate (do not skip)

Don't build the SaaS until there are **≥ 3 inbound "can I pay for hosting/sharing?" signals** (Phase-3 risk register). Convert design partners to paid pilots first — that _is_ early revenue, done by hand, and it tells you the registry's real shape. Until then this stays a blueprint.

## Stack (chosen; confirm the open items before step 1)

Next.js (App Router, Vercel) · Supabase Postgres + Supabase Auth (GitHub OAuth) · Prisma (schema + migrations + `orgId`-scoped server queries) · Stripe (Checkout + Portal + webhooks). Reuse **`@arrow71/core`** (pure, dependency-free) server-side to parse/compile/validate — don't reimplement engine logic. A Supabase MCP is available for DB ops.

Open decisions (ARCHITECTURE §7): auth provider (Supabase vs Clerk), DB host, the private repo name, pricing confirm.

## Build sequence (smallest paid product first)

1. **Foundation** — Next app, Supabase Auth (GitHub login), Prisma schema, orgs + memberships, create-org flow.
2. **Registry MVP** — `arrow login`/`publish` (CLI side), `GET/POST /api/registry/:org/:system`, CLI/Action remote-mode (`@org/system`). _This alone is sellable._
3. **Analytics** — `POST /api/ingest` (counts only, never source) + the dashboard (drift over time, top rules, consistency score).
4. **Governance** — roles, change review, audit log.
5. **Billing** — Stripe Checkout + Portal + webhooks; gate private registries/seats behind Team+.
6. **Business** — SSO (WorkOS), multiple systems, priority support.

Charge-money MVP = 1 + 2 + 5. Ship the registry wedge before anything else.

## Integration with the OSS repo

The client changes live in the **public** `arrow` repo (CLI/Action), kept additive and opt-in: a remote branch in `loadSystem()` when `arrow.config.json`'s `system` starts with `@`, plus `arrow login`/`publish` and fire-and-forget `/api/ingest`. Everything must still work fully offline/local with no Cloud. Keep the public repo's open-core boundary intact — only the _client_ touches the public repo; all server/multi-tenant code stays here.

## Security must-haves

`orgId`-scope every query (Postgres RLS as backstop); hash API tokens at rest, scope + revoke them; validate `arrowSource` via `@arrow71/core` before storing; rate-limit publish/ingest; analytics is counts + rule ids + repo/commit metadata only.

## Conventions

Match the OSS repo where sensible (TypeScript strict, Prettier, small commits, tests). When scaffolding, prefer the Next App Router with route handlers for the API; keep the dashboard server-components-first. Add tests for the registry resolve/publish and token auth early — they're the security surface.
