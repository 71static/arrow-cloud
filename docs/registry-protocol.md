# Registry protocol + auth

The contract between the OSS client (`arrow` CLI, GitHub Action, MCP server) and Arrow Cloud. Design goal: **Cloud is opt-in and additive** — everything still works fully local/offline; pointing at `@org/system` just resolves it remotely.

## Resolution rule (one line of CLI change)

`arrow.config.json` already has `{ "system": "design.arrow" }`. Add the remote form:

```json
{ "system": "@acme/web" } // remote: resolve from the registry
{ "system": "design.arrow" } // local path: unchanged behavior
```

In `loadSystem()`: if `system` starts with `@`, resolve remotely (with cache); else read the file as today. That's the only change to the existing resolver.

## Auth

- **Tokens**, hashed at rest, scoped (`registry:read`, `registry:write`, `ingest:write`), revocable.
- `arrow login` → opens a browser to create/copy a token, stored in `~/.arrow/credentials` (`{ "token": "...", "host": "https://arrow71.dev" }`).
- CI uses `ARROW_TOKEN` (and optional `ARROW_HOST`). The Action takes a `token:` input → sets `ARROW_TOKEN`.
- Header: `Authorization: Bearer <token>`. Public systems are readable with no token.

## Endpoints

Base: `https://arrow71.dev/api` (or `cloud.arrow71.dev`).

### Publish a version

```
POST /api/registry/:org/:system/versions
Authorization: Bearer <token>           # scope registry:write, maintainer+
Content-Type: application/json

{ "arrowSource": "arrow \"Web\" v1\n...", "tokens": { "color.blue.60": "#2b6cff" } }

→ 201 { "system": "@acme/web", "version": "1", "contentHash": "sha256-…", "isLatest": true }
```

Server parses with `@arrow71/core` (validates it's well-formed), computes `contentHash`, stores an immutable `SystemVersion`, moves `latest`. If governance/change-review is on, status = `pending` until an admin approves.

### Resolve a system

```
GET /api/registry/:org/:system?version=latest        # version optional, default latest
Authorization: Bearer <token>                         # omit for public systems

→ 200 {
    "system": "@acme/web",
    "version": "1",
    "contentHash": "sha256-…",
    "arrowSource": "…",
    "tokens": { … },
    "compiledContext": "# Design system: Web…"     # optional, server-precompiled
  }
```

The CLI caches the response under `~/.arrow/cache/<contentHash>.json`; on next run it sends `If-None-Match: <contentHash>` and accepts `304` to stay offline-fast. If the network is down and a cache exists, use it and warn.

### Ingest a check run (analytics)

```
POST /api/ingest
Authorization: Bearer <token>                         # scope ingest:write
Content-Type: application/json

{
  "systemSlug": "@acme/web", "systemVersion": "1",
  "repo": "acme/web", "branch": "main", "commitSha": "abc123",
  "agent": "claude-code",
  "filesScanned": 214, "errorCount": 3, "advisoryCount": 1, "baselinedCount": 40,
  "rules": { "no-raw-color": 2, "spacing-step": 1 }
}

→ 202 {}
```

**Privacy (non-negotiable):** counts + rule ids + repo/commit metadata only — **never source code**. `agent` is a tool name detected from the CLI's own environment (e.g. `claude-code`, `cursor`, `github-actions`) so drift can be segmented per assistant — a fingerprint of the invoking tool, never of the code. Ingestion is opt-in: off unless a token is present and `analytics` isn't disabled in config. Document exactly what's sent.

## CLI / Action changes (client side, in the OSS repo)

- `arrow login` / `arrow logout` — manage `~/.arrow/credentials`.
- `arrow publish [--system design.arrow]` — push the local system to `@org/system` (org/slug from `arrow.config.json` `publish` field or a flag).
- `loadSystem()` — remote branch when `system` starts with `@` (fetch + cache, as above); add `--token` / `ARROW_TOKEN`.
- `check` / the Action — after a run, if a token is present and analytics is enabled, POST to `/api/ingest` (fire-and-forget; never fail the build on an ingest error).
- All of this is behind opt-in config, so the OSS stays fully functional with zero Cloud.

## Versioning

- A version string comes from the `.arrow` header (`arrow "Web" v1`), uniquified per system; `contentHash` (sha256 of `arrowSource` + canonicalized `tokens`) is the cache key and dedupe guard.
- Versions are **immutable**; re-publishing identical content is a no-op that just moves `latest`.
- A repo can pin (`"system": "@acme/web@1"`) or float (`@acme/web`, = latest).

## Security checklist

- Tokens hashed (argon2/bcrypt or SHA-256 + pepper); shown once at creation.
- Every query scoped by `orgId` from the token/session; Postgres RLS as backstop.
- Rate-limit publish + ingest; cap payload sizes; validate `arrowSource` via the engine before storing.
- Public-read only when `visibility = public`; everything else requires a scoped token.
