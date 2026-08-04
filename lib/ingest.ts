/**
 * Analytics ingest — records a compact `arrow check` run for the drift
 * dashboard. The privacy contract is non-negotiable and enforced here, not just
 * documented: counts + rule ids + repo/commit metadata only. Source code, file
 * contents, and violation snippets never enter this path.
 *
 * Authorization: a token with `ingest:write`, bound to the org. The org is taken
 * from the credential, never the body — a token can only write its own org's
 * analytics. Sessions can't ingest (machine-only).
 */
import { hasScope } from '@/lib/auth/tokens';
import { type AuthContext, RegistryError } from '@/lib/registry';

/** The only fields we accept. Anything else in the body is ignored. */
export interface IngestPayload {
  systemSlug?: string | null;
  systemVersion?: string | null;
  repo?: string | null;
  branch?: string | null;
  commitSha?: string | null;
  agent?: string | null;
  filesScanned?: number;
  errorCount?: number;
  advisoryCount?: number;
  baselinedCount?: number;
  rules?: Record<string, number>;
}

export interface CheckRunRecord {
  orgId: string;
  systemSlug: string | null;
  systemVersion: string | null;
  repo: string | null;
  branch: string | null;
  commitSha: string | null;
  agent: string | null;
  filesScanned: number;
  errorCount: number;
  advisoryCount: number;
  baselinedCount: number;
  ruleStats: { rule: string; count: number }[];
}

export interface IngestStore {
  insertCheckRun(record: CheckRunRecord): Promise<void>;
}

/** Caps so a single ingest can't store an unbounded rule map. */
const MAX_RULES = 200;
const MAX_STRING = 200;

function clampInt(value: unknown): number {
  const n = typeof value === 'number' ? Math.floor(value) : 0;
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1_000_000_000) : 0;
}

function clampStr(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed.slice(0, MAX_STRING);
}

/** Reduce an untrusted rules object to a bounded list of `{ rule, count }`. */
function sanitizeRules(rules: unknown): { rule: string; count: number }[] {
  if (!rules || typeof rules !== 'object') return [];
  const out: { rule: string; count: number }[] = [];
  for (const [rule, count] of Object.entries(rules as Record<string, unknown>)) {
    if (out.length >= MAX_RULES) break;
    const id = clampStr(rule);
    const c = clampInt(count);
    if (id && c > 0) out.push({ rule: id, count: c });
  }
  return out;
}

export async function recordCheckRun(
  store: IngestStore,
  args: { auth: AuthContext; payload: IngestPayload },
): Promise<void> {
  const { auth, payload } = args;

  if (auth.kind === 'anonymous' || auth.orgId === null) {
    throw new RegistryError(401, 'unauthorized', 'Analytics requires a token.');
  }
  if (auth.kind !== 'token' || !hasScope(auth.scopes, 'ingest:write')) {
    throw new RegistryError(403, 'insufficient_scope', 'Token lacks ingest:write.');
  }

  await store.insertCheckRun({
    orgId: auth.orgId, // from the credential, never the body
    systemSlug: clampStr(payload.systemSlug),
    systemVersion: clampStr(payload.systemVersion),
    repo: clampStr(payload.repo),
    branch: clampStr(payload.branch),
    commitSha: clampStr(payload.commitSha),
    agent: clampStr(payload.agent),
    filesScanned: clampInt(payload.filesScanned),
    errorCount: clampInt(payload.errorCount),
    advisoryCount: clampInt(payload.advisoryCount),
    baselinedCount: clampInt(payload.baselinedCount),
    ruleStats: sanitizeRules(payload.rules),
  });
}
