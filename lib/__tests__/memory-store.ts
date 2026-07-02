import type {
  AuditEntry,
  OrgRow,
  Plan,
  RegistryStore,
  SystemRow,
  Visibility,
  VersionRow,
} from '@/lib/registry';
import type { Tokens } from '@/lib/arrow/engine';

/**
 * In-memory `RegistryStore` mirroring Prisma semantics (composite uniqueness,
 * single `latest` per system, immutable inserts). Lets the registry service's
 * authorization/visibility/dedupe logic be tested without a database.
 */
export function createMemoryStore() {
  const orgs = new Map<string, OrgRow>();
  const systems: SystemRow[] = [];
  const versions: VersionRow[] = [];
  const audits: AuditEntry[] = [];
  let seq = 0;
  const nextId = (p: string): string => `${p}_${++seq}`;

  function seedOrg(slug: string, plan: Plan = 'team', changeReview = false): OrgRow {
    const org: OrgRow = { id: nextId('org'), slug, plan, changeReview };
    orgs.set(slug, org);
    return org;
  }

  function seedSystem(orgId: string, slug: string, visibility: Visibility, name = slug): SystemRow {
    const sys: SystemRow = { id: nextId('sys'), orgId, slug, name, visibility };
    systems.push(sys);
    return sys;
  }

  function seedVersion(
    systemId: string,
    version: string,
    overrides: Partial<VersionRow> = {},
  ): VersionRow {
    if (overrides.isLatest) {
      for (const v of versions) if (v.systemId === systemId) v.isLatest = false;
    }
    const tokens: Tokens = overrides.tokens ?? {};
    const v: VersionRow = {
      id: nextId('ver'),
      systemId,
      version,
      contentHash: overrides.contentHash ?? `sha256-${version}`,
      arrowSource: overrides.arrowSource ?? `arrow "X" v${version}\nspace: 0 4 8\n`,
      tokens,
      compiledContext: overrides.compiledContext ?? null,
      status: overrides.status ?? 'published',
      isLatest: overrides.isLatest ?? false,
      createdAt: new Date(0),
    };
    versions.push(v);
    return v;
  }

  const store: RegistryStore = {
    async findOrg(slug) {
      return orgs.get(slug) ?? null;
    },
    async findSystem(orgId, slug) {
      return systems.find((s) => s.orgId === orgId && s.slug === slug) ?? null;
    },
    async createSystem(input) {
      return seedSystem(input.orgId, input.slug, input.visibility, input.name);
    },
    async findVersionByHash(systemId, contentHash) {
      return versions.find((v) => v.systemId === systemId && v.contentHash === contentHash) ?? null;
    },
    async findVersionByNumber(systemId, version) {
      return versions.find((v) => v.systemId === systemId && v.version === version) ?? null;
    },
    async findVersionById(versionId) {
      return versions.find((v) => v.id === versionId) ?? null;
    },
    async findSystemById(systemId) {
      return systems.find((s) => s.id === systemId) ?? null;
    },
    async findLatestVersion(systemId) {
      return (
        versions.find((v) => v.systemId === systemId && v.isLatest && v.status === 'published') ??
        null
      );
    },
    async insertVersion(input, makeLatest) {
      if (makeLatest) {
        for (const v of versions) if (v.systemId === input.systemId) v.isLatest = false;
      }
      const v: VersionRow = {
        id: nextId('ver'),
        ...input,
        isLatest: makeLatest,
        createdAt: new Date(0),
      };
      versions.push(v);
      return v;
    },
    async setLatest(systemId, versionId) {
      for (const v of versions) if (v.systemId === systemId) v.isLatest = v.id === versionId;
    },
    async approvePendingVersion(systemId, versionId) {
      for (const v of versions) {
        if (v.systemId === systemId) v.isLatest = v.id === versionId;
        if (v.id === versionId) v.status = 'published';
      }
    },
    async rejectPendingVersion(versionId) {
      for (const v of versions)
        if (v.id === versionId) {
          v.status = 'rejected';
          v.isLatest = false;
        }
    },
    async audit(entry) {
      audits.push(entry);
    },
  };

  return { store, orgs, systems, versions, audits, seedOrg, seedSystem, seedVersion };
}
