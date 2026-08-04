import 'server-only';
import { Prisma, type SystemVersion } from '@prisma/client';
import { atomic, type Db } from '@/lib/tenant-db';
import type {
  NewVersion,
  OrgRow,
  RegistryStore,
  SystemRow,
  Visibility,
  VersionRow,
} from '@/lib/registry';
import type { Tokens } from '@/lib/arrow/engine';

function mapVersion(v: SystemVersion): VersionRow {
  return {
    id: v.id,
    systemId: v.systemId,
    version: v.version,
    contentHash: v.contentHash,
    arrowSource: v.arrowSource,
    tokens: (v.tokens ?? {}) as Tokens,
    compiledContext: v.compiledContext,
    status: v.status,
    isLatest: v.isLatest,
    createdAt: v.createdAt,
  };
}

/**
 * Adapt a Prisma client — or an open transaction from `withOrg`, which scopes
 * RLS to the credential's org — to the `RegistryStore` port.
 */
export function prismaRegistryStore(db: Db): RegistryStore {
  return {
    async findOrg(slug): Promise<OrgRow | null> {
      const org = await db.organization.findUnique({ where: { slug } });
      return org
        ? { id: org.id, slug: org.slug, plan: org.plan, changeReview: org.changeReview }
        : null;
    },

    async findSystem(orgId, slug): Promise<SystemRow | null> {
      const sys = await db.designSystem.findUnique({
        where: { orgId_slug: { orgId, slug } },
      });
      return sys
        ? {
            id: sys.id,
            orgId: sys.orgId,
            slug: sys.slug,
            name: sys.name,
            visibility: sys.visibility,
          }
        : null;
    },

    async createSystem(input): Promise<SystemRow> {
      const sys = await db.designSystem.create({
        data: {
          orgId: input.orgId,
          slug: input.slug,
          name: input.name,
          visibility: input.visibility as Visibility,
        },
      });
      return {
        id: sys.id,
        orgId: sys.orgId,
        slug: sys.slug,
        name: sys.name,
        visibility: sys.visibility,
      };
    },

    async findVersionByHash(systemId, contentHash): Promise<VersionRow | null> {
      const v = await db.systemVersion.findFirst({ where: { systemId, contentHash } });
      return v ? mapVersion(v) : null;
    },

    async findVersionByNumber(systemId, version): Promise<VersionRow | null> {
      const v = await db.systemVersion.findUnique({
        where: { systemId_version: { systemId, version } },
      });
      return v ? mapVersion(v) : null;
    },

    async findLatestVersion(systemId): Promise<VersionRow | null> {
      const v = await db.systemVersion.findFirst({
        where: { systemId, isLatest: true, status: 'published' },
      });
      return v ? mapVersion(v) : null;
    },

    async findVersionById(versionId): Promise<VersionRow | null> {
      const v = await db.systemVersion.findUnique({ where: { id: versionId } });
      return v ? mapVersion(v) : null;
    },

    async findSystemById(systemId): Promise<SystemRow | null> {
      const sys = await db.designSystem.findUnique({ where: { id: systemId } });
      return sys
        ? {
            id: sys.id,
            orgId: sys.orgId,
            slug: sys.slug,
            name: sys.name,
            visibility: sys.visibility,
          }
        : null;
    },

    async insertVersion(input: NewVersion, makeLatest): Promise<VersionRow> {
      const created = await atomic(db, async (tx) => {
        if (makeLatest) {
          await tx.systemVersion.updateMany({
            where: { systemId: input.systemId, isLatest: true },
            data: { isLatest: false },
          });
        }
        return tx.systemVersion.create({
          data: {
            systemId: input.systemId,
            version: input.version,
            contentHash: input.contentHash,
            arrowSource: input.arrowSource,
            tokens: input.tokens as Prisma.InputJsonValue,
            compiledContext: input.compiledContext,
            status: input.status,
            isLatest: makeLatest,
            createdById: input.createdById,
          },
        });
      });
      return mapVersion(created);
    },

    async setLatest(systemId, versionId): Promise<void> {
      await atomic(db, async (tx) => {
        await tx.systemVersion.updateMany({
          where: { systemId, isLatest: true },
          data: { isLatest: false },
        });
        await tx.systemVersion.update({
          where: { id: versionId },
          data: { isLatest: true },
        });
      });
    },

    async approvePendingVersion(systemId, versionId): Promise<void> {
      await atomic(db, async (tx) => {
        await tx.systemVersion.updateMany({
          where: { systemId, isLatest: true },
          data: { isLatest: false },
        });
        await tx.systemVersion.update({
          where: { id: versionId },
          data: { status: 'published', isLatest: true },
        });
      });
    },

    async rejectPendingVersion(versionId): Promise<void> {
      await db.systemVersion.update({
        where: { id: versionId },
        data: { status: 'rejected', isLatest: false },
      });
    },

    async audit(entry): Promise<void> {
      await db.auditLog.create({
        data: {
          orgId: entry.orgId,
          actorId: entry.actorId,
          action: entry.action,
          target: entry.target,
          meta: (entry.meta ?? undefined) as Prisma.InputJsonValue | undefined,
        },
      });
    },
  };
}
