# Arrow Cloud — the hosted layer (Phase 4)

> ⚠️ **Proprietary / private. This is NOT open source and must NOT go in the public `71static/arrow` repo.** Arrow Cloud is the commercial half of the open-core line: the local engine, CLI, MCP server, and Action are Apache-2.0 and free forever; the hosted, multiplayer features live here and are paid.

Arrow Cloud is what teams pay for: a hosted place to **share one design system across repos**, **see drift over time**, and **govern who can change the system** — with the CLI and GitHub Action pulling from it.

## Status: built, verified end-to-end, pre-launch

The registry (publish/resolve, tokens, tenancy), governance (roles, change review, audit log), members + invitations, the drift analytics loop (ingest **and** dashboard), and the Stripe billing scaffold are implemented and tested (81 unit tests; the full CLI→cloud loop verified against a live server: publish → resolve → 304 revalidation → check → ingest → drift data). The OSS client side (`arrow login/publish`, remote `@org/system`, analytics) shipped in the public repo as **v0.6.0**.

To go live: follow **[docs/DEPLOY.md](./docs/DEPLOY.md)** (Vercel + Supabase auth redirect + Stripe webhook + Upstash rate limiter).

## Contents

- **[IMPLEMENTATION.md](./IMPLEMENTATION.md)** — what's built, where, and the security properties.
- **[docs/DEPLOY.md](./docs/DEPLOY.md)** — the go-live checklist.
- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — stack, tenancy, the four surfaces, billing, security, and the build sequence.
- **[prisma/schema.prisma](./prisma/schema.prisma)** — the multi-tenant data model.
- **[docs/registry-protocol.md](./docs/registry-protocol.md)** — the client↔cloud contract (how the CLI/Action publish and pull a shared `@org/system`).

A 71static product, under the same house as Arrow.
