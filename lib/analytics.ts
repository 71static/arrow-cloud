/**
 * Drift analytics (pure) — the read side of `/api/ingest`. Turns raw CheckRun
 * rows into the dashboard's three artifacts: drift over time, most-broken
 * rules, and per-repo consistency. No I/O here (see `lib/analytics-store.ts`
 * for the Prisma-backed loader), so scoring and bucketing are unit-testable —
 * `lib/__tests__/analytics.test.ts`.
 *
 * Consistency score: `100 × (1 − errors / files scanned)`, clamped to 0–100 —
 * "of every 100 files the agents touched, how many came out on-system." Null
 * when nothing was scanned in the window.
 */

export interface RunRow {
  createdAt: Date;
  repo: string | null;
  errorCount: number;
  advisoryCount: number;
  baselinedCount: number;
  filesScanned: number;
}

export interface DriftDay {
  /** UTC day, `YYYY-MM-DD` */
  date: string;
  runs: number;
  errors: number;
  advisories: number;
}

export interface RuleCount {
  rule: string;
  count: number;
}

export interface RepoStat {
  repo: string;
  runs: number;
  files: number;
  errors: number;
  advisories: number;
  baselined: number;
  lastRun: Date;
  score: number | null;
}

export interface DriftAnalytics {
  windowDays: number;
  totalRuns: number;
  totalErrors: number;
  totalAdvisories: number;
  totalBaselined: number;
  totalFiles: number;
  reposReporting: number;
  /** org-wide consistency score for the window (null = nothing scanned) */
  score: number | null;
  /** score change vs the equal-length previous window (null = no baseline) */
  scoreDelta: number | null;
  /** zero-filled, oldest → newest */
  days: DriftDay[];
  topRules: RuleCount[];
  /** sorted: most errors first */
  repos: RepoStat[];
}

export function consistencyScore(errors: number, files: number): number | null {
  if (files <= 0) return null;
  const raw = 100 * (1 - errors / files);
  return Math.round(Math.min(100, Math.max(0, raw)));
}

function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Pure aggregation over the window's rows. `now` is injected for testability. */
export function computeDrift(args: {
  runs: RunRow[];
  previous: { errors: number; files: number };
  topRules: RuleCount[];
  windowDays: number;
  now: Date;
}): DriftAnalytics {
  const { runs, previous, topRules, windowDays, now } = args;

  // Zero-filled day buckets, oldest → newest, ending today (UTC).
  const buckets = new Map<string, DriftDay>();
  for (let i = windowDays - 1; i >= 0; i--) {
    const day = utcDay(new Date(now.getTime() - i * 86_400_000));
    buckets.set(day, { date: day, runs: 0, errors: 0, advisories: 0 });
  }

  const repoMap = new Map<string, RepoStat>();
  let totalErrors = 0;
  let totalAdvisories = 0;
  let totalBaselined = 0;
  let totalFiles = 0;

  for (const run of runs) {
    totalErrors += run.errorCount;
    totalAdvisories += run.advisoryCount;
    totalBaselined += run.baselinedCount;
    totalFiles += run.filesScanned;

    const bucket = buckets.get(utcDay(run.createdAt));
    if (bucket) {
      bucket.runs += 1;
      bucket.errors += run.errorCount;
      bucket.advisories += run.advisoryCount;
    }

    const key = run.repo ?? '(unattributed)';
    const repo = repoMap.get(key) ?? {
      repo: key,
      runs: 0,
      files: 0,
      errors: 0,
      advisories: 0,
      baselined: 0,
      lastRun: run.createdAt,
      score: null,
    };
    repo.runs += 1;
    repo.files += run.filesScanned;
    repo.errors += run.errorCount;
    repo.advisories += run.advisoryCount;
    repo.baselined += run.baselinedCount;
    if (run.createdAt > repo.lastRun) repo.lastRun = run.createdAt;
    repoMap.set(key, repo);
  }

  const repos = [...repoMap.values()]
    .map((r) => ({ ...r, score: consistencyScore(r.errors, r.files) }))
    .sort((a, b) => b.errors - a.errors || b.runs - a.runs);

  const score = consistencyScore(totalErrors, totalFiles);
  const prevScore = consistencyScore(previous.errors, previous.files);

  return {
    windowDays,
    totalRuns: runs.length,
    totalErrors,
    totalAdvisories,
    totalBaselined,
    totalFiles,
    reposReporting: repos.length,
    score,
    scoreDelta: score !== null && prevScore !== null ? score - prevScore : null,
    days: [...buckets.values()],
    topRules,
    repos,
  };
}
