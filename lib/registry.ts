/**
 * Registry service — the security-critical core of Arrow Cloud.
 *
 * Resolve and publish `@org/system` versions with tenant isolation, visibility
 * rules, scope/role authorization, immutable versioning, and content-hash
 * dedupe. Written against a small `RegistryStore` port (not PrismaClient
 * directly) so every authorization branch is unit-testable with an in-memory
 * fake — see `lib/__tests__/registry.test.ts`. The Prisma-backed implementation
 * lives in `lib/registry-store.ts`.
 *
 * Invariants enforced here:
 *  - every lookup is scoped by orgId derived from the credential, never the body;
 *  - a private system is invisible (404, not 403) to other tenants and anon;
 *  - versions are immutable: reusing a version string with new content is 409;
 *  - identical content re-published is a no-op that just moves `latest`.
 */
import { hasScope, type Scope } from '@/lib/auth/tokens';
import { validateArrowSource, type Tokens } from '@/lib/arrow/engine';

export type Role = 'owner' | 'admin' | 'maintainer' | 'member';
export type Visibility = 'public' | 'private';
export type Plan = 'free' | 'team' | 'business' | 'enterprise';
export type VersionStatus = 'draft' | 'pending' | 'published' | 'rejected';

const ROLE_RANK: Record<Role, number> = { member: 0, maintainer: 1, admin: 2, owner: 3 };

export function roleAtLeast(role: Role | null, min: Role): boolean {
  return role !== null && ROLE_RANK[role] >= ROLE_RANK[min];
}

/* ─────────────────────────────── auth context ───────────────────────────── */

/**
 * Who is making the call. Built from either a hashed API token (CLI/CI) or a
 * dashboard session. `orgId` is the tenant the credential is bound to — the
 * single source of tenant truth; request paths/bodies never widen it.
 */
export interface AuthContext {
  kind: 'token' | 'session' | 'anonymous';
  userId: string | null;
  orgId: string | null;
  role: Role | null;
  scopes: Scope[];
}

export const ANONYMOUS: AuthContext = {
  kind: 'anonymous',
  userId: null,
  orgId: null,
  role: null,
  scopes: [],
};

export class RegistryError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly detail?: string,
  ) {
    super(message);
    this.name = 'RegistryError';
  }
}

/* ─────────────────────────────── store port ─────────────────────────────── */

export interface OrgRow {
  id: string;
  slug: string;
  plan: Plan;
  changeReview: boolean;
}

export interface SystemRow {
  id: string;
  orgId: string;
  slug: string;
  name: string;
  visibility: Visibility;
}

export interface VersionRow {
  id: string;
  systemId: string;
  version: string;
  contentHash: string;
  arrowSource: string;
  tokens: Tokens;
  compiledContext: string | null;
  status: VersionStatus;
  isLatest: boolean;
  createdAt: Date;
}

export interface NewVersion {
  systemId: string;
  version: string;
  contentHash: string;
  arrowSource: string;
  tokens: Tokens;
  compiledContext: string | null;
  status: VersionStatus;
  createdById: string | null;
}

export interface AuditEntry {
  orgId: string;
  actorId: string | null;
  action: string;
  target?: string;
  meta?: unknown;
}

export interface RegistryStore {
  findOrg(slug: string): Promise<OrgRow | null>;
  findSystem(orgId: string, slug: string): Promise<SystemRow | null>;
  createSystem(input: {
    orgId: string;
    slug: string;
    name: string;
    visibility: Visibility;
  }): Promise<SystemRow>;
  findVersionByHash(systemId: string, contentHash: string): Promise<VersionRow | null>;
  findVersionByNumber(systemId: string, version: string): Promise<VersionRow | null>;
  findVersionById(versionId: string): Promise<VersionRow | null>;
  findLatestVersion(systemId: string): Promise<VersionRow | null>;
  findSystemById(systemId: string): Promise<SystemRow | null>;
  /** Insert an immutable version. If `makeLatest`, atomically clear other latests first. */
  insertVersion(input: NewVersion, makeLatest: boolean): Promise<VersionRow>;
  /** Move the `latest` pointer onto an existing version (dedupe re-publish path). */
  setLatest(systemId: string, versionId: string): Promise<void>;
  /** Approve a pending version: mark it published and make it latest, atomically. */
  approvePendingVersion(systemId: string, versionId: string): Promise<void>;
  /** Reject a pending version: mark it rejected (never served, kept for history). */
  rejectPendingVersion(versionId: string): Promise<void>;
  audit(entry: AuditEntry): Promise<void>;
}

/* ─────────────────────────────── resolve ────────────────────────────────── */

export interface ResolveBody {
  system: string;
  version: string;
  contentHash: string;
  visibility: Visibility;
  arrowSource: string;
  tokens: Tokens;
  compiledContext: string | null;
}

export type ResolveOutcome =
  { status: 304; contentHash: string } | { status: 200; contentHash: string; body: ResolveBody };

function handle(orgSlug: string, systemSlug: string): string {
  return `@${orgSlug}/${systemSlug}`;
}

/** A private system is invisible to outsiders: same 404 as a missing one. */
function notFound(): never {
  throw new RegistryError(404, 'system_not_found', 'System not found.');
}

export async function resolveSystem(
  store: RegistryStore,
  args: {
    orgSlug: string;
    systemSlug: string;
    version?: string | null;
    ifNoneMatch?: string | null;
    auth: AuthContext;
  },
): Promise<ResolveOutcome> {
  const org = await store.findOrg(args.orgSlug);
  if (!org) notFound();

  const system = await store.findSystem(org.id, args.systemSlug);
  if (!system) notFound();

  // Authorize read.
  if (system.visibility === 'private') {
    const sameTenant = args.auth.orgId === org.id && args.auth.kind !== 'anonymous';
    if (!sameTenant) notFound(); // don't reveal the system to other tenants
    const allowed =
      args.auth.kind === 'token'
        ? hasScope(args.auth.scopes, 'registry:read')
        : roleAtLeast(args.auth.role, 'member');
    if (!allowed) {
      throw new RegistryError(403, 'insufficient_scope', 'Token lacks registry:read.');
    }
  }

  const wantsPinned = args.version && args.version !== 'latest';
  const version = wantsPinned
    ? await store.findVersionByNumber(system.id, args.version as string)
    : await store.findLatestVersion(system.id);

  if (!version || version.status !== 'published') {
    throw new RegistryError(404, 'version_not_found', 'No published version matches.');
  }

  const ifNoneMatch = args.ifNoneMatch?.replace(/^W\//, '').replace(/"/g, '').trim();
  if (ifNoneMatch && ifNoneMatch === version.contentHash) {
    return { status: 304, contentHash: version.contentHash };
  }

  return {
    status: 200,
    contentHash: version.contentHash,
    body: {
      system: handle(args.orgSlug, args.systemSlug),
      version: version.version,
      contentHash: version.contentHash,
      visibility: system.visibility,
      arrowSource: version.arrowSource,
      tokens: version.tokens,
      compiledContext: version.compiledContext,
    },
  };
}

/* ─────────────────────────────── publish ────────────────────────────────── */

export interface PublishOutcome {
  system: string;
  version: string;
  contentHash: string;
  isLatest: boolean;
  status: VersionStatus;
  /** false when an identical content hash already existed (no-op re-publish). */
  created: boolean;
}

export async function publishVersion(
  store: RegistryStore,
  args: {
    orgSlug: string;
    systemSlug: string;
    arrowSource: unknown;
    tokens: unknown;
    auth: AuthContext;
    /** visibility to use only when the system is created on first publish */
    visibility?: Visibility;
  },
): Promise<PublishOutcome> {
  const org = await store.findOrg(args.orgSlug);
  if (!org) {
    throw new RegistryError(404, 'org_not_found', 'Organization not found.');
  }

  // Authorize write. A token's `registry:write` scope IS its authority (minted by
  // a maintainer); a dashboard session is gated on role instead.
  if (args.auth.kind === 'anonymous') {
    throw new RegistryError(401, 'unauthorized', 'Authentication required to publish.');
  }
  if (args.auth.orgId !== org.id) {
    throw new RegistryError(403, 'forbidden', 'Credential is not scoped to this organization.');
  }
  if (args.auth.kind === 'token') {
    if (!hasScope(args.auth.scopes, 'registry:write')) {
      throw new RegistryError(403, 'insufficient_scope', 'Token lacks registry:write.');
    }
  } else if (!roleAtLeast(args.auth.role, 'maintainer')) {
    throw new RegistryError(403, 'insufficient_role', 'Requires the maintainer role or higher.');
  }

  // Validate via the engine BEFORE any write. Throws ArrowValidationError → 422.
  const validated = validateArrowSource(args.arrowSource, args.tokens);
  const source = args.arrowSource as string; // narrowed: validation guarantees a string

  const existingSystem = await store.findSystem(org.id, args.systemSlug);

  // Billing gate: private registries require Team+. A free org can still publish,
  // but only public systems. Only checked on creation (visibility is immutable here).
  const visibility: Visibility = args.visibility ?? 'private';
  if (!existingSystem && visibility === 'private' && org.plan === 'free') {
    throw new RegistryError(
      402,
      'plan_required',
      'Private registries require the Team plan or higher.',
      'publish as public (visibility: "public"), or upgrade the org',
    );
  }

  const system =
    existingSystem ??
    (await store.createSystem({
      orgId: org.id,
      slug: args.systemSlug,
      name: validated.name,
      visibility,
    }));

  // Dedupe: identical content already stored → no-op, just ensure it's latest.
  const byHash = await store.findVersionByHash(system.id, validated.contentHash);
  if (byHash) {
    if (byHash.status === 'published' && !byHash.isLatest) {
      await store.setLatest(system.id, byHash.id);
    }
    return {
      system: handle(args.orgSlug, args.systemSlug),
      version: byHash.version,
      contentHash: byHash.contentHash,
      isLatest: byHash.status === 'published',
      status: byHash.status,
      created: false,
    };
  }

  // Immutability: same version string, different content → conflict.
  const byNumber = await store.findVersionByNumber(system.id, validated.version);
  if (byNumber && byNumber.contentHash !== validated.contentHash) {
    throw new RegistryError(
      409,
      'version_exists',
      `Version "${validated.version}" already exists with different content.`,
      'bump the version in the .arrow header, or re-publish identical content',
    );
  }

  // Governance: when change-review is on, a publish lands as `pending` and does
  // NOT move `latest` — an admin approves it first. `latest` keeps serving the
  // last approved version in the meantime.
  const status: VersionStatus = org.changeReview ? 'pending' : 'published';
  const makeLatest = status === 'published';

  const inserted = await store.insertVersion(
    {
      systemId: system.id,
      version: validated.version,
      contentHash: validated.contentHash,
      arrowSource: source,
      tokens: validated.canonicalTokens,
      compiledContext: validated.compiledContext,
      status,
      createdById: args.auth.userId,
    },
    makeLatest,
  );

  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: status === 'pending' ? 'system.submit' : 'system.publish',
    target: `${handle(args.orgSlug, args.systemSlug)}@${validated.version}`,
    meta: { contentHash: validated.contentHash, systemCreated: existingSystem === null, status },
  });

  return {
    system: handle(args.orgSlug, args.systemSlug),
    version: inserted.version,
    contentHash: inserted.contentHash,
    isLatest: inserted.isLatest,
    status: inserted.status,
    created: true,
  };
}

/* ─────────────────────────── change review (governance) ─────────────────── */

export interface ReviewOutcome {
  system: string;
  version: string;
  status: VersionStatus;
}

/**
 * Resolve a pending version by id and authorize an admin+ reviewer in its org.
 * Shared by approve and reject. Returns the version and its system.
 */
async function loadPendingForReview(
  store: RegistryStore,
  args: { orgSlug: string; versionId: string; auth: AuthContext },
): Promise<{ org: OrgRow; system: SystemRow; version: VersionRow }> {
  const org = await store.findOrg(args.orgSlug);
  if (!org) throw new RegistryError(404, 'org_not_found', 'Organization not found.');

  // Reviewing is a governance action: admin or owner, in the same org.
  if (args.auth.orgId !== org.id) {
    throw new RegistryError(403, 'forbidden', 'Credential is not scoped to this organization.');
  }
  if (!roleAtLeast(args.auth.role, 'admin')) {
    throw new RegistryError(403, 'insufficient_role', 'Requires the admin role or higher.');
  }

  const version = await store.findVersionById(args.versionId);
  if (!version) throw new RegistryError(404, 'version_not_found', 'Version not found.');

  const system = await store.findSystemById(version.systemId);
  if (!system || system.orgId !== org.id) {
    // The version isn't in this org — treat as not found (no cross-tenant peeking).
    throw new RegistryError(404, 'version_not_found', 'Version not found.');
  }
  if (version.status !== 'pending') {
    throw new RegistryError(409, 'not_pending', `Version is ${version.status}, not pending.`);
  }
  return { org, system, version };
}

/** Approve a pending version: publish it and make it latest. Admin+ only. */
export async function approveVersion(
  store: RegistryStore,
  args: { orgSlug: string; versionId: string; auth: AuthContext },
): Promise<ReviewOutcome> {
  const { org, system, version } = await loadPendingForReview(store, args);
  await store.approvePendingVersion(system.id, version.id);
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'system.approve',
    target: `${handle(org.slug, system.slug)}@${version.version}`,
    meta: { versionId: version.id, contentHash: version.contentHash },
  });
  return { system: handle(org.slug, system.slug), version: version.version, status: 'published' };
}

/** Reject a pending version: mark it rejected. Admin+ only. */
export async function rejectVersion(
  store: RegistryStore,
  args: { orgSlug: string; versionId: string; auth: AuthContext },
): Promise<ReviewOutcome> {
  const { org, system, version } = await loadPendingForReview(store, args);
  await store.rejectPendingVersion(version.id);
  await store.audit({
    orgId: org.id,
    actorId: args.auth.userId,
    action: 'system.reject',
    target: `${handle(org.slug, system.slug)}@${version.version}`,
    meta: { versionId: version.id, contentHash: version.contentHash },
  });
  return { system: handle(org.slug, system.slug), version: version.version, status: 'rejected' };
}
