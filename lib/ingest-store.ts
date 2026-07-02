import 'server-only';
import type { PrismaClient } from '@prisma/client';
import type { CheckRunRecord, IngestStore } from '@/lib/ingest';

/** Adapt a PrismaClient to the `IngestStore` port. Writes counts only. */
export function prismaIngestStore(db: PrismaClient): IngestStore {
  return {
    async insertCheckRun(record: CheckRunRecord): Promise<void> {
      await db.checkRun.create({
        data: {
          orgId: record.orgId,
          systemSlug: record.systemSlug,
          systemVersion: record.systemVersion,
          repo: record.repo,
          branch: record.branch,
          commitSha: record.commitSha,
          filesScanned: record.filesScanned,
          errorCount: record.errorCount,
          advisoryCount: record.advisoryCount,
          baselinedCount: record.baselinedCount,
          ruleStats: {
            create: record.ruleStats.map((r) => ({ rule: r.rule, count: r.count })),
          },
        },
      });
    },
  };
}
