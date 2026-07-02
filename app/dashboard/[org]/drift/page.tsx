import Link from 'next/link';
import { requireUser } from '@/lib/auth/session';
import { requireMembership } from '@/lib/tenancy';
import { driftAnalytics } from '@/lib/analytics-store';
import { DriftChart } from '@/components/drift-chart';
import { timeAgo } from '@/lib/format';

function ScorePill({ score }: { score: number | null }) {
  if (score === null) return <span className="pill text-muted">—</span>;
  const tone =
    score >= 95
      ? 'border-emerald-200 bg-emerald-500/10 text-emerald-700'
      : score >= 80
        ? 'border-amber-200 bg-amber-500/10 text-amber-700'
        : 'border-red-200 bg-red-500/10 text-red-700';
  return <span className={`pill ${tone}`}>{score}</span>;
}

export default async function DriftPage({ params }: { params: Promise<{ org: string }> }) {
  const { org: orgSlug } = await params;
  const user = await requireUser();
  const { org } = await requireMembership(user.id, orgSlug);

  const drift = await driftAnalytics(org.id, 30);
  const hasData = drift.totalRuns > 0;
  const maxRule = Math.max(1, ...drift.topRules.map((r) => r.count));

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Drift</h2>
          <p className="text-sm text-muted">
            What the agents wrote vs the system — across every repo, last {drift.windowDays} days.
          </p>
        </div>
      </div>

      {!hasData ? (
        <div className="card p-6">
          <p className="font-medium">No check runs reported yet</p>
          <p className="mt-1 max-w-[60ch] text-sm text-muted">
            Every <span className="mono">arrow check</span> with a token reports counts here — rule
            ids and totals only, never source code. Wire a repo in two steps:
          </p>
          <pre className="card mono mt-4 overflow-x-auto bg-canvas p-4 text-sm leading-relaxed">
            {`# 1. a token with ingest:write (Tokens tab), then in the repo:
export ARROW_TOKEN=arrow_…

# 2. point the repo at a published system and check as usual
#    arrow.config.json → { "system": "@${orgSlug}/web" }
arrow check "src/**/*.{tsx,jsx,css}"`}
          </pre>
          <p className="mt-3 text-sm text-muted">
            In CI, pass the token to the Action:{' '}
            <span className="mono">token: {'${{ secrets.ARROW_TOKEN }}'}</span>. Need a token?{' '}
            <Link href={`/dashboard/${orgSlug}/tokens`} className="text-accent">
              Create one →
            </Link>
          </p>
        </div>
      ) : (
        <>
          {/* summary row */}
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="card p-4">
              <div className="text-xs font-medium tracking-wide text-muted uppercase">
                Consistency
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums">
                  {drift.score !== null ? drift.score : '—'}
                </span>
                {drift.scoreDelta !== null && drift.scoreDelta !== 0 && (
                  <span
                    className={`text-sm font-medium tabular-nums ${
                      drift.scoreDelta > 0 ? 'text-emerald-600' : 'text-red-600'
                    }`}
                  >
                    {drift.scoreDelta > 0 ? '+' : ''}
                    {drift.scoreDelta}
                  </span>
                )}
              </div>
              <div className="mt-1 text-xs text-muted">
                of 100 · vs previous {drift.windowDays}d
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs font-medium tracking-wide text-muted uppercase">
                Errors caught
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{drift.totalErrors}</div>
              <div className="mt-1 text-xs text-muted">{drift.totalAdvisories} advisories</div>
            </div>
            <div className="card p-4">
              <div className="text-xs font-medium tracking-wide text-muted uppercase">
                Check runs
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{drift.totalRuns}</div>
              <div className="mt-1 text-xs text-muted">
                {drift.totalFiles.toLocaleString()} files scanned
              </div>
            </div>
            <div className="card p-4">
              <div className="text-xs font-medium tracking-wide text-muted uppercase">
                Repos reporting
              </div>
              <div className="mt-1 text-2xl font-semibold tabular-nums">{drift.reposReporting}</div>
              <div className="mt-1 text-xs text-muted">{drift.totalBaselined} baselined (debt)</div>
            </div>
          </div>

          {/* drift over time */}
          <div className="card p-5">
            <div className="mb-4 flex items-baseline justify-between">
              <h3 className="font-semibold">Drift over time</h3>
              <span className="text-xs text-muted">violations per day</span>
            </div>
            <DriftChart days={drift.days} />
          </div>

          <div className="grid gap-3 lg:grid-cols-2">
            {/* most-broken rules */}
            <div className="card p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="font-semibold">Most-broken rules</h3>
                <span className="text-xs text-muted">last {drift.windowDays}d</span>
              </div>
              {drift.topRules.length === 0 ? (
                <p className="text-sm text-muted">No rule violations in the window.</p>
              ) : (
                <ul className="space-y-3">
                  {drift.topRules.map((r) => (
                    <li key={r.rule}>
                      <div className="flex items-baseline justify-between text-sm">
                        <span className="mono">{r.rule}</span>
                        <span className="tabular-nums text-muted">{r.count}</span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas">
                        <div
                          className="h-full rounded-full bg-accent"
                          style={{ width: `${Math.max(2, (r.count / maxRule) * 100)}%` }}
                        />
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* per-repo consistency */}
            <div className="card p-5">
              <div className="mb-4 flex items-baseline justify-between">
                <h3 className="font-semibold">Repos</h3>
                <span className="text-xs text-muted">consistency = on-system files per 100</span>
              </div>
              <div className="divide-y divide-line">
                {drift.repos.slice(0, 12).map((r) => (
                  <div key={r.repo} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                    <div className="min-w-0 flex-1">
                      <div className="mono truncate text-sm">{r.repo}</div>
                      <div className="mt-0.5 text-xs text-muted">
                        {r.runs} run{r.runs === 1 ? '' : 's'} · {r.errors} error
                        {r.errors === 1 ? '' : 's'} · last {timeAgo(r.lastRun)}
                      </div>
                    </div>
                    <ScorePill score={r.score} />
                  </div>
                ))}
                {drift.repos.length > 12 && (
                  <div className="pt-2.5 text-xs text-muted">
                    …and {drift.repos.length - 12} more
                  </div>
                )}
              </div>
            </div>
          </div>

          <p className="text-xs text-muted">
            Privacy: runs carry counts, rule ids, and repo/commit metadata only — source code never
            leaves the repo. Consistency is 100 × (1 − errors ÷ files scanned).
          </p>
        </>
      )}
    </div>
  );
}
