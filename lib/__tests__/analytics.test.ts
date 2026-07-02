import { describe, expect, test } from 'vitest';
import { computeDrift, consistencyScore, type RunRow } from '@/lib/analytics';

const NOW = new Date('2026-07-02T12:00:00Z');

function run(partial: Partial<RunRow>): RunRow {
  return {
    createdAt: NOW,
    repo: 'acme/web',
    errorCount: 0,
    advisoryCount: 0,
    baselinedCount: 0,
    filesScanned: 0,
    ...partial,
  };
}

describe('consistencyScore', () => {
  test('is 100 × (1 − errors/files), clamped and rounded', () => {
    expect(consistencyScore(0, 200)).toBe(100);
    expect(consistencyScore(3, 100)).toBe(97);
    expect(consistencyScore(150, 100)).toBe(0); // clamp at 0
    expect(consistencyScore(1, 3)).toBe(67);
  });

  test('is null when nothing was scanned', () => {
    expect(consistencyScore(0, 0)).toBeNull();
    expect(consistencyScore(5, 0)).toBeNull();
  });
});

describe('computeDrift', () => {
  test('zero-fills the window and buckets runs by UTC day', () => {
    const drift = computeDrift({
      runs: [
        run({ createdAt: new Date('2026-07-01T09:00:00Z'), errorCount: 2, filesScanned: 10 }),
        run({ createdAt: new Date('2026-07-01T18:00:00Z'), advisoryCount: 1, filesScanned: 5 }),
        run({ createdAt: new Date('2026-06-30T00:30:00Z'), errorCount: 1, filesScanned: 10 }),
      ],
      previous: { errors: 0, files: 0 },
      topRules: [],
      windowDays: 7,
      now: NOW,
    });

    expect(drift.days).toHaveLength(7);
    expect(drift.days[0]?.date).toBe('2026-06-26');
    expect(drift.days[6]?.date).toBe('2026-07-02');

    const july1 = drift.days.find((d) => d.date === '2026-07-01');
    expect(july1).toMatchObject({ runs: 2, errors: 2, advisories: 1 });
    const june30 = drift.days.find((d) => d.date === '2026-06-30');
    expect(june30).toMatchObject({ runs: 1, errors: 1 });
  });

  test('aggregates per-repo stats with scores, worst first', () => {
    const drift = computeDrift({
      runs: [
        run({ repo: 'acme/web', errorCount: 10, filesScanned: 100 }),
        run({ repo: 'acme/web', errorCount: 0, filesScanned: 100 }),
        run({ repo: 'acme/docs', errorCount: 0, filesScanned: 50 }),
        run({ repo: null, errorCount: 1, filesScanned: 2 }),
      ],
      previous: { errors: 0, files: 0 },
      topRules: [],
      windowDays: 7,
      now: NOW,
    });

    expect(drift.reposReporting).toBe(3);
    expect(drift.repos[0]?.repo).toBe('acme/web'); // most errors first
    expect(drift.repos[0]?.score).toBe(95); // 10 errors / 200 files
    expect(drift.repos.find((r) => r.repo === 'acme/docs')?.score).toBe(100);
    expect(drift.repos.find((r) => r.repo === '(unattributed)')?.score).toBe(50);
  });

  test('org score and delta vs the previous window', () => {
    const drift = computeDrift({
      runs: [run({ errorCount: 5, filesScanned: 100 })],
      previous: { errors: 20, files: 100 },
      topRules: [],
      windowDays: 30,
      now: NOW,
    });
    expect(drift.score).toBe(95);
    expect(drift.scoreDelta).toBe(15); // 95 now vs 80 before — improving

    const noBaseline = computeDrift({
      runs: [run({ errorCount: 5, filesScanned: 100 })],
      previous: { errors: 0, files: 0 },
      topRules: [],
      windowDays: 30,
      now: NOW,
    });
    expect(noBaseline.scoreDelta).toBeNull();
  });

  test('carries totals and top rules through', () => {
    const drift = computeDrift({
      runs: [
        run({ errorCount: 3, advisoryCount: 2, baselinedCount: 40, filesScanned: 10 }),
        run({ errorCount: 1, filesScanned: 5 }),
      ],
      previous: { errors: 0, files: 0 },
      topRules: [
        { rule: 'no-raw-color', count: 3 },
        { rule: 'spacing-step', count: 1 },
      ],
      windowDays: 7,
      now: NOW,
    });
    expect(drift.totalRuns).toBe(2);
    expect(drift.totalErrors).toBe(4);
    expect(drift.totalAdvisories).toBe(2);
    expect(drift.totalBaselined).toBe(40);
    expect(drift.totalFiles).toBe(15);
    expect(drift.topRules[0]?.rule).toBe('no-raw-color');
  });
});
