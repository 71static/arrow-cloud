# Arrow Cloud — architecture & plan

_Phase 4 blueprint · June 2026 · proprietary_

## 1. What teams pay for (and the open-core line)

The free OSS does everything a **single developer on a single repo** needs: author a `.arrow`, serve it over MCP, validate locally and in CI. Arrow Cloud sells the **multiplayer, historical, and governed** layer a _team_ needs:

1. **Hosted registry** — publish a versioned `.arrow` system once, reference it as `@org/system` from every repo; the CLI and Action pull it instead of each repo keeping its own copy.
2. **Drift analytics** — every `arrow check` run reports counts; the dashboard shows drift over time, the most-broken rules, and a per-repo consistency score. This is the artifact a design-system lead screenshots for their boss.
3. **Governance** — orgs, roles, and change review: who is allowed to change the shared system, with approval.
4. **Private registries + tokens** — auth for the CLI/CI to read private systems.

Boundary rule (never violate it): _free is single-player and local; paid is multiplayer and hosted._

## 2. Stack decision (ADR)

**Chosen:** Next.js (App Router) on Vercel · Supabase Postgres + Supabase Auth · Prisma (schema + migrations + server queries) · Stripe (billing) · the existing `@arrow71/core` reused server-side for any validation/compile the API needs.

| Concern          | Choice                                                     | Why / alternatives                                                                                                                                                      |
| ---------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App + API        | **Next.js App Router** (Vercel)                            | One deploy for dashboard + API routes; matches the studio stack; route handlers are the registry/ingest API. Alt: separate Hono/Express API — unnecessary at this size. |
| DB               | **Supabase Postgres**                                      | Managed Postgres + Auth + RLS in one; a Supabase MCP is already connected for ops. Alt: Neon + Auth.js.                                                                 |
| Auth             | **Supabase Auth** (email + GitHub OAuth)                   | GitHub login is the right default for a dev tool. Business-tier **SSO/SAML via WorkOS** added later. Alt: Clerk (faster, paid).                                         |
| ORM              | **Prisma**                                                 | Typed schema + migrations; server-side queries scoped by `orgId`. (Drizzle is the lighter alt; Prisma chosen for familiarity.)                                          |
| Tenant isolation | **app-level scoping** (+ Postgres RLS as defense-in-depth) | Every query carries `orgId` from the session/token; RLS policies are the backstop.                                                                                      |
| Billing          | **Stripe**                                                 | Checkout + Customer Portal + webhooks; seats via subscription quantities.                                                                                               |
| Registry storage | **Postgres rows** (system + version blobs)                 | `.arrow` + DTCG are small text; no object store needed at MVP. Large token files → Supabase Storage later.                                                              |

Reuse `@arrow71/core` on the server (it's pure + dependency-free) to parse/compile/validate without duplicating logic.

## 3. Architecture overview

```
 developer / CI                         Arrow Cloud (Next.js on Vercel)
 ┌───────────────┐   HTTPS + token   ┌──────────────────────────────┐
 │ arrow CLI      │ ───────────────▶ │ /api/registry/:org/:sys      │  publish / resolve a system
 │ GitHub Action  │ ───────────────▶ │ /api/ingest                  │  check-run analytics
 │ MCP server     │ ───────────────▶ │ /api/registry/... (context)  │  serve compiled context
 └───────────────┘                   │ /dashboard (orgs, drift, gov)│  the paid UI
                                      │ /api/stripe/webhook          │  billing
                                      └──────────────┬───────────────┘
                                                     │ Prisma (orgId-scoped)
                                                ┌────▼─────┐
                                                │ Postgres │  (Supabase)
                                                └──────────┘
```

The OSS client gains a thin "remote" mode: if `arrow.config.json` points at `@org/system`, the CLI/Action fetch it from the registry with a token (and POST run stats to `/api/ingest`). Everything still works fully offline/local without Cloud — Cloud is opt-in.

## 4. The four surfaces (MVP scope)

**Registry.** `arrow publish` uploads the parsed `.arrow` + its DTCG tokens as a new immutable **version** under `@org/system`; `latest` is a moving pointer. `arrow.config.json: { "system": "@org/system" }` makes `check`/`context`/the Action resolve it over HTTPS (cached locally by version hash). Public systems readable without a token; private need one.

**Analytics.** On each `check`, the CLI/Action POST a compact run record (repo, commit, system version, per-rule violation counts, files scanned — _counts, not source_) to `/api/ingest`. The dashboard renders: drift over time, most-broken rules, per-repo consistency score, new-vs-baselined. Privacy: never send source code; counts + rule ids only; opt-in, documented.

**Governance.** Org roles (`owner`/`admin`/`maintainer`/`member`). Only `maintainer+` can publish a new system version; optional **change review** (a publish creates a pending version that an admin approves). Audit log of who changed what.

**Private registries + tokens.** Personal + CI tokens (scoped, hashed at rest, revocable). `arrow login` stores a token in `~/.arrow/credentials`; CI uses `ARROW_TOKEN`.

## 5. Billing & pricing

Tiers (from the roadmap; revisit with real data):

| Tier         | Price                     | Seats            | Gets                                                     |
| ------------ | ------------------------- | ---------------- | -------------------------------------------------------- |
| Free         | $0                        | unlimited local  | OSS + a **public** hosted registry                       |
| **Team**     | **$99/mo** (+$15/seat >5) | ≤5 then per-seat | private registry, drift analytics, cross-repo sharing    |
| **Business** | **$499/mo**               | ≤20              | + SSO, governance/approvals, audit log, multiple systems |
| Enterprise   | custom                    | unlimited        | + SCIM, security review, SLA, on-prem option             |

Stripe: self-serve **Checkout** to start a subscription; **Customer Portal** for seat/plan changes; **webhooks** keep `Subscription` state in Postgres; seats = subscription quantity reconciled against active members. Annual = 2 months free.

## 6. Build sequence (smallest paid product first)

Ship the **wedge** — shared registry — before anything else; it's the feature with the clearest "we need this as a team" pull.

1. **Foundation** — Next app, Supabase Auth (GitHub login), Prisma schema, orgs + memberships, create-org flow.
2. **Registry MVP** — `arrow login` / `arrow publish`; `/api/registry` resolve; CLI/Action remote-mode (`@org/system`). _This alone is sellable._
3. **Analytics** — `/api/ingest` + the dashboard (drift over time, top rules, consistency score).
4. **Governance** — roles, change review, audit log.
5. **Billing** — Stripe Checkout + Portal + webhooks; gate private registries/seats behind Team+.
6. **Business polish** — SSO (WorkOS), multiple systems, priority support.

MVP to charge money = steps 1–2 + 5 (registry + billing); 3 makes it sticky; 4 unlocks Business.

## 7. Decisions for Luca (resolve before step 1)

- **Auth provider:** Supabase Auth (recommended, since the Supabase MCP is wired) vs Clerk.
- **DB host:** Supabase vs Neon.
- **Where it's hosted/repo:** new **private** repo `71static/arrow-cloud` (recommended) — never public.
- **Pricing confirm:** keep the $99 / $499 anchors or adjust after partner conversations.

## 8. The gate (do not skip)

Don't build past this blueprint until **≥3 inbound "can I pay for hosting/sharing?"** signals exist (Phase-3 risk register). Until then: keep the OSS funnel compounding, convert design partners to paid pilots (which _is_ early Arrow Cloud revenue, manually), and let those pilots specify the registry's real-world shape.
