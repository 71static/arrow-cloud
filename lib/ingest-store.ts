import 'server-only';
import type { Db } from '@/lib/tenant-db';
import type { CheckRunRecord, IngestStore } from '@/lib/ingest';

/** Adapt a Prisma client (or a `withOrg` transaction) to the `IngestStore` port. */
export function prismaIngestStore(db: Db): IngestStore {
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
          agent: record.agent,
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
