import type { DriftDay } from '@/lib/analytics';

/**
 * Drift over time — errors (red) stacked over advisories (grey) per day.
 * Server-rendered SVG: no client JS, scales with the card via viewBox.
 */
export function DriftChart({ days }: { days: DriftDay[] }) {
  const BAR = 8;
  const GAP = 4;
  const H = 120;
  const W = days.length * (BAR + GAP) - GAP;
  const max = Math.max(1, ...days.map((d) => d.errors + d.advisories));

  return (
    <div>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-32 w-full"
        preserveAspectRatio="none"
        role="img"
        aria-label="Violations per day"
      >
        {days.map((d, i) => {
          const x = i * (BAR + GAP);
          const errH = Math.round((d.errors / max) * (H - 4));
          const advH = Math.round((d.advisories / max) * (H - 4));
          const total = d.errors + d.advisories;
          return (
            <g key={d.date}>
              <title>{`${d.date} — ${d.errors} error(s), ${d.advisories} advisory, ${d.runs} run(s)`}</title>
              {/* faint track so quiet days are still visible */}
              <rect x={x} y={0} width={BAR} height={H} className="fill-canvas" />
              {advH > 0 && (
                <rect
                  x={x}
                  y={H - errH - advH}
                  width={BAR}
                  height={advH}
                  className="fill-slate-300"
                />
              )}
              {errH > 0 && (
                <rect x={x} y={H - errH} width={BAR} height={errH} className="fill-red-500" />
              )}
              {total === 0 && d.runs > 0 && (
                <rect x={x} y={H - 2} width={BAR} height={2} className="fill-emerald-400" />
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span>{days[0]?.date}</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-red-500" /> errors
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-slate-300" /> advisories
          </span>
          <span className="flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-emerald-400" /> clean run
          </span>
        </span>
        <span>{days[days.length - 1]?.date}</span>
      </div>
    </div>
  );
}
