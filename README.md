# Arrow Cloud — the hosted layer (Phase 4)

> ⚠️ **Proprietary / private. This is NOT open source and must NOT go in the public `71static/arrow` repo.** Arrow Cloud is the commercial half of the open-core line: the local engine, CLI, MCP server, and Action are Apache-2.0 and free forever; the hosted, multiplayer features live here and are paid.

Arrow Cloud is what teams pay for: a hosted place to **share one design system across repos**, **see drift over time**, and **govern who can change the system** — with the CLI and GitHub Action pulling from it.

## Status: blueprint

This folder is the build-ready design, written before the build on purpose. **Do not start coding the SaaS until the Phase-3 demand gate is met:** ≥ 3 inbound "can I pay for hosting/sharing?" signals (or 3 design-partner pilots asking for it). Until then, keep shipping Arrow OSS and instrument for that signal (the CLI/Action already point people toward a hosted registry where it would help).

When the signal lands, build in the sequence in `ARCHITECTURE.md` — registry MVP first.

## Contents

- **[ARCHITECTURE.md](./ARCHITECTURE.md)** — stack, tenancy, the four surfaces, billing, security, and the build sequence.
- **[prisma/schema.prisma](./prisma/schema.prisma)** — the multi-tenant data model.
- **[docs/registry-protocol.md](./docs/registry-protocol.md)** — the client↔cloud contract (how the CLI/Action publish and pull a shared `@org/system`).

A 71static product, under the same house as Arrow.
