import { describe, expect, it } from 'vitest';
import { recordCheckRun, type CheckRunRecord, type IngestStore } from '@/lib/ingest';
import { ANONYMOUS, type AuthContext } from '@/lib/registry';

function captureStore() {
  const records: CheckRunRecord[] = [];
  const store: IngestStore = {
    async insertCheckRun(record) {
      records.push(record);
    },
  };
  return { store, records };
}

const ingestToken: AuthContext = {
  kind: 'token',
  userId: null,
  orgId: 'org_acme',
  role: null,
  scopes: ['ingest:write'],
};

describe('recordCheckRun — authorization', () => {
  it('rejects anonymous callers', async () => {
    const { store } = captureStore();
    await expect(recordCheckRun(store, { auth: ANONYMOUS, payload: {} })).rejects.toMatchObject({
      status: 401,
    });
  });

  it('rejects tokens without ingest:write', async () => {
    const { store } = captureStore();
    await expect(
      recordCheckRun(store, {
        auth: { ...ingestToken, scopes: ['registry:read'] },
        payload: {},
      }),
    ).rejects.toMatchObject({ status: 403, code: 'insufficient_scope' });
  });
});

describe('recordCheckRun — privacy & sanitization', () => {
  it('binds the org to the token, never the body', async () => {
    const { store, records } = captureStore();
    await recordCheckRun(store, {
      auth: ingestToken,
      // a hostile body trying to write another org / smuggle source
      payload: { repo: 'acme/web', ...({ orgId: 'org_evil', source: 'secret code' } as object) },
    });
    expect(records[0]?.orgId).toBe('org_acme');
    // only known analytics fields are ever present on the record
    expect(Object.keys(records[0] ?? {}).sort()).toEqual(
      [
        'advisoryCount',
        'agent',
        'baselinedCount',
        'branch',
        'commitSha',
        'errorCount',
        'filesScanned',
        'orgId',
        'repo',
        'ruleStats',
        'systemSlug',
        'systemVersion',
      ].sort(),
    );
  });

  it('records the reporting tool as provenance (a name, nothing more)', async () => {
    const { store, records } = captureStore();
    await recordCheckRun(store, {
      auth: ingestToken,
      payload: { agent: 'claude-code' },
    });
    expect(records[0]?.agent).toBe('claude-code');
    const { store: s2, records: r2 } = captureStore();
    await recordCheckRun(s2, { auth: ingestToken, payload: {} });
    expect(r2[0]?.agent).toBeNull();
  });

  it('clamps counts to non-negative integers', async () => {
    const { store, records } = captureStore();
    await recordCheckRun(store, {
      auth: ingestToken,
      payload: { filesScanned: 214, errorCount: -5, advisoryCount: 1.9 },
    });
    expect(records[0]?.filesScanned).toBe(214);
    expect(records[0]?.errorCount).toBe(0);
    expect(records[0]?.advisoryCount).toBe(1);
  });

  it('sanitizes the rules map (drops empty keys and non-positive counts)', async () => {
    const { store, records } = captureStore();
    await recordCheckRun(store, {
      auth: ingestToken,
      payload: { rules: { 'no-raw-color': 2, 'spacing-step': 0, '': 5 } },
    });
    expect(records[0]?.ruleStats).toEqual([{ rule: 'no-raw-color', count: 2 }]);
  });
});
