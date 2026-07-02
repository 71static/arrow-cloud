/**
 * Prisma-backed loader for the drift dashboard — the only DB-aware analytics
 * code. Aggregation/scoring logic lives in `lib/analytics.ts` (pure).
 */
import 'server-only';
import { db } from '@/lib/db';
import { computeDrift, type DriftAnalytics } from '@/lib/analytics';

/** Load and aggregate the org's drift for the window (default: 30 days). */
export async function driftAnalytics(orgId: string, windowDays = 30): Promise<DriftAnalytics> {
  const now = new Date();
  const since = new Date(now.getTime() - windowDays * 86_400_000);
  const prevSince = new Date(now.getTime() - 2 * windowDays * 86_400_000);

  const [runs, prev, ruleRows] = await Promise.all([
    db.checkRun.findMany({
      where: { orgId, createdAt: { gte: since } },
      select: {
        createdAt: true,
        repo: true,
        errorCount: true,
        advisoryCount: true,
        baselinedCount: true,
        filesScanned: true,
      },
      orderBy: { createdAt: 'asc' },
    }),
    db.checkRun.aggregate({
      where: { orgId, createdAt: { gte: prevSince, lt: since } },
      _sum: { errorCount: true, filesScanned: true },
    }),
    db.ruleStat.groupBy({
      by: ['rule'],
      where: { checkRun: { orgId, createdAt: { gte: since } } },
      _sum: { count: true },
      orderBy: { _sum: { count: 'desc' } },
      take: 8,
    }),
  ]);

  return computeDrift({
    runs,
    previous: {
      errors: prev._sum.errorCount ?? 0,
      files: prev._sum.filesScanned ?? 0,
    },
    topRules: ruleRows.map((r) => ({ rule: r.rule, count: r._sum.count ?? 0 })),
    windowDays,
    now,
  });
}
