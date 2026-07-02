import { beforeEach, describe, expect, it } from 'vitest';
import {
  ANONYMOUS,
  approveVersion,
  publishVersion,
  rejectVersion,
  resolveSystem,
  RegistryError,
  roleAtLeast,
  type AuthContext,
} from '@/lib/registry';
import { ArrowValidationError } from '@/lib/arrow/engine';
import { createMemoryStore } from './memory-store';

const SRC_V1 = `arrow "Web" v1
color:
  action -> {color.blue.60} : "primary"
space: 0 4 8 16
`;
const SRC_V1_ALT = `arrow "Web" v1
color:
  action -> {color.red.60} : "primary"
space: 0 4 8 16
`;
const SRC_V2 = `arrow "Web" v2
space: 0 4 8 16 24
`;

function tokenAuth(orgId: string, scopes: AuthContext['scopes']): AuthContext {
  return { kind: 'token', userId: null, orgId, role: null, scopes };
}
function sessionAuth(orgId: string, role: AuthContext['role']): AuthContext {
  return { kind: 'session', userId: 'u1', orgId, role, scopes: [] };
}

async function expectError(p: Promise<unknown>, status: number, code: string) {
  await expect(p).rejects.toMatchObject({ status, code });
}

describe('roleAtLeast', () => {
  it('ranks roles correctly', () => {
    expect(roleAtLeast('owner', 'maintainer')).toBe(true);
    expect(roleAtLeast('maintainer', 'maintainer')).toBe(true);
    expect(roleAtLeast('member', 'maintainer')).toBe(false);
    expect(roleAtLeast(null, 'member')).toBe(false);
  });
});

describe('resolveSystem — visibility & tenancy', () => {
  let s: ReturnType<typeof createMemoryStore>;
  let acmeId: string;
  let otherId: string;

  beforeEach(() => {
    s = createMemoryStore();
    acmeId = s.seedOrg('acme').id;
    otherId = s.seedOrg('other').id;
    const pub = s.seedSystem(acmeId, 'tokens', 'public');
    s.seedVersion(pub.id, '1', { isLatest: true, contentHash: 'sha256-pub1' });
    const priv = s.seedSystem(acmeId, 'web', 'private');
    s.seedVersion(priv.id, '1', { isLatest: true, contentHash: 'sha256-web1' });
  });

  it('serves a public system to an anonymous caller', async () => {
    const out = await resolveSystem(s.store, {
      orgSlug: 'acme',
      systemSlug: 'tokens',
      auth: ANONYMOUS,
    });
    expect(out.status).toBe(200);
    if (out.status === 200) {
      expect(out.body.system).toBe('@acme/tokens');
      expect(out.body.visibility).toBe('public');
    }
  });

  it('hides a private system from anonymous callers (404, not 403)', async () => {
    await expectError(
      resolveSystem(s.store, { orgSlug: 'acme', systemSlug: 'web', auth: ANONYMOUS }),
      404,
      'system_not_found',
    );
  });

  it('hides a private system from another tenant entirely', async () => {
    await expectError(
      resolveSystem(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        auth: tokenAuth(otherId, ['registry:read', 'registry:write']),
      }),
      404,
      'system_not_found',
    );
  });

  it('serves a private system to an in-tenant registry:read token', async () => {
    const out = await resolveSystem(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      auth: tokenAuth(acmeId, ['registry:read']),
    });
    expect(out.status).toBe(200);
  });

  it('rejects an in-tenant token lacking registry:read with 403', async () => {
    await expectError(
      resolveSystem(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        auth: tokenAuth(acmeId, ['ingest:write']),
      }),
      403,
      'insufficient_scope',
    );
  });

  it('serves a private system to any in-tenant member session', async () => {
    const out = await resolveSystem(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      auth: sessionAuth(acmeId, 'member'),
    });
    expect(out.status).toBe(200);
  });

  it('404s a missing org or system', async () => {
    await expectError(
      resolveSystem(s.store, { orgSlug: 'ghost', systemSlug: 'web', auth: ANONYMOUS }),
      404,
      'system_not_found',
    );
  });

  it('404s a pinned version that does not exist', async () => {
    await expectError(
      resolveSystem(s.store, {
        orgSlug: 'acme',
        systemSlug: 'tokens',
        version: '99',
        auth: ANONYMOUS,
      }),
      404,
      'version_not_found',
    );
  });

  it('returns 304 when If-None-Match matches the content hash', async () => {
    const out = await resolveSystem(s.store, {
      orgSlug: 'acme',
      systemSlug: 'tokens',
      ifNoneMatch: '"sha256-pub1"',
      auth: ANONYMOUS,
    });
    expect(out.status).toBe(304);
  });
});

describe('publishVersion — authorization', () => {
  let s: ReturnType<typeof createMemoryStore>;
  let acmeId: string;
  let otherId: string;

  beforeEach(() => {
    s = createMemoryStore();
    acmeId = s.seedOrg('acme').id;
    otherId = s.seedOrg('other').id;
  });

  it('rejects anonymous publishes with 401', async () => {
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: SRC_V1,
        tokens: {},
        auth: ANONYMOUS,
      }),
      401,
      'unauthorized',
    );
  });

  it('rejects a cross-tenant token with 403 forbidden', async () => {
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: SRC_V1,
        tokens: {},
        auth: tokenAuth(otherId, ['registry:write']),
      }),
      403,
      'forbidden',
    );
  });

  it('rejects an in-tenant token without registry:write', async () => {
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: SRC_V1,
        tokens: {},
        auth: tokenAuth(acmeId, ['registry:read']),
      }),
      403,
      'insufficient_scope',
    );
  });

  it('rejects a member session (needs maintainer+)', async () => {
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: SRC_V1,
        tokens: {},
        auth: sessionAuth(acmeId, 'member'),
      }),
      403,
      'insufficient_role',
    );
  });

  it('rejects an invalid .arrow source before any write', async () => {
    await expect(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: 'not a real system',
        tokens: {},
        auth: tokenAuth(acmeId, ['registry:write']),
      }),
    ).rejects.toBeInstanceOf(ArrowValidationError);
    expect(s.versions).toHaveLength(0);
  });
});

describe('publishVersion — versioning semantics', () => {
  let s: ReturnType<typeof createMemoryStore>;
  let acmeId: string;
  const writer = (orgId: string) => tokenAuth(orgId, ['registry:write']);

  beforeEach(() => {
    s = createMemoryStore();
    acmeId = s.seedOrg('acme').id;
  });

  it('creates the system on first publish and logs an audit entry', async () => {
    const out = await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V1,
      tokens: { 'color.blue.60': '#2b6cff' },
      auth: writer(acmeId),
    });
    expect(out.created).toBe(true);
    expect(out.version).toBe('1');
    expect(out.isLatest).toBe(true);
    expect(s.systems).toHaveLength(1);
    expect(s.audits[0]).toMatchObject({ action: 'system.publish', orgId: acmeId });
  });

  it('treats identical content as a no-op re-publish (dedupe)', async () => {
    const args = {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V1,
      tokens: { 'color.blue.60': '#2b6cff' },
      auth: writer(acmeId),
    };
    await publishVersion(s.store, args);
    const second = await publishVersion(s.store, args);
    expect(second.created).toBe(false);
    expect(s.versions).toHaveLength(1);
  });

  it('rejects reusing a version string with different content (409, immutable)', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V1,
      tokens: {},
      auth: writer(acmeId),
    });
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        arrowSource: SRC_V1_ALT,
        tokens: {},
        auth: writer(acmeId),
      }),
      409,
      'version_exists',
    );
  });

  it('moves latest forward on a new version', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V1,
      tokens: {},
      auth: writer(acmeId),
    });
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    const latest = s.versions.filter((v) => v.isLatest);
    expect(latest).toHaveLength(1);
    expect(latest[0]?.version).toBe('2');
  });
});

describe('publishVersion — billing gate', () => {
  it('blocks a free org from creating a private system (402)', async () => {
    const s = createMemoryStore();
    const freeId = s.seedOrg('indie', 'free').id;
    await expectError(
      publishVersion(s.store, {
        orgSlug: 'indie',
        systemSlug: 'web',
        arrowSource: SRC_V1,
        tokens: {},
        visibility: 'private',
        auth: tokenAuth(freeId, ['registry:write']),
      }),
      402,
      'plan_required',
    );
    expect(s.systems).toHaveLength(0);
  });

  it('lets a free org publish a public system', async () => {
    const s = createMemoryStore();
    const freeId = s.seedOrg('indie', 'free').id;
    const out = await publishVersion(s.store, {
      orgSlug: 'indie',
      systemSlug: 'web',
      arrowSource: SRC_V1,
      tokens: {},
      visibility: 'public',
      auth: tokenAuth(freeId, ['registry:write']),
    });
    expect(out.created).toBe(true);
    expect(s.systems[0]?.visibility).toBe('public');
  });
});

describe('change review (governance)', () => {
  let s: ReturnType<typeof createMemoryStore>;
  let acmeId: string;
  const writer = (orgId: string) => tokenAuth(orgId, ['registry:write']);
  const pendingV2 = () => s.versions.find((v) => v.version === '2');

  beforeEach(() => {
    s = createMemoryStore();
    acmeId = s.seedOrg('acme', 'business', true).id; // change-review ON
    const sys = s.seedSystem(acmeId, 'web', 'private');
    s.seedVersion(sys.id, '1', { isLatest: true, contentHash: 'sha256-web1' });
  });

  it('lands a publish as pending without moving latest', async () => {
    const out = await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    expect(out.status).toBe('pending');
    expect(out.isLatest).toBe(false);
    const latest = s.versions.filter((v) => v.isLatest);
    expect(latest).toHaveLength(1);
    expect(latest[0]?.version).toBe('1');
    expect(s.audits.at(-1)?.action).toBe('system.submit');
  });

  it('keeps serving the last approved version while a change is pending', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    const out = await resolveSystem(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      auth: tokenAuth(acmeId, ['registry:read']),
    });
    expect(out.status).toBe(200);
    if (out.status === 200) expect(out.body.version).toBe('1');
  });

  it('lets an admin approve a pending version → published + latest', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    const res = await approveVersion(s.store, {
      orgSlug: 'acme',
      versionId: pendingV2()!.id,
      auth: sessionAuth(acmeId, 'admin'),
    });
    expect(res.status).toBe('published');
    expect(s.versions.filter((v) => v.isLatest)[0]?.version).toBe('2');
    expect(s.audits.some((a) => a.action === 'system.approve')).toBe(true);
  });

  it('forbids a maintainer from approving (needs admin+)', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    await expectError(
      approveVersion(s.store, {
        orgSlug: 'acme',
        versionId: pendingV2()!.id,
        auth: sessionAuth(acmeId, 'maintainer'),
      }),
      403,
      'insufficient_role',
    );
  });

  it('keeps a rejected version out of resolve', async () => {
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    const res = await rejectVersion(s.store, {
      orgSlug: 'acme',
      versionId: pendingV2()!.id,
      auth: sessionAuth(acmeId, 'admin'),
    });
    expect(res.status).toBe('rejected');
    await expectError(
      resolveSystem(s.store, {
        orgSlug: 'acme',
        systemSlug: 'web',
        version: '2',
        auth: tokenAuth(acmeId, ['registry:read']),
      }),
      404,
      'version_not_found',
    );
  });

  it('cannot approve a version that is not pending', async () => {
    const v1 = s.versions.find((v) => v.version === '1');
    await expectError(
      approveVersion(s.store, {
        orgSlug: 'acme',
        versionId: v1!.id,
        auth: sessionAuth(acmeId, 'admin'),
      }),
      409,
      'not_pending',
    );
  });

  it('cannot review another tenant’s version', async () => {
    const otherId = s.seedOrg('other').id;
    await publishVersion(s.store, {
      orgSlug: 'acme',
      systemSlug: 'web',
      arrowSource: SRC_V2,
      tokens: {},
      auth: writer(acmeId),
    });
    await expectError(
      approveVersion(s.store, {
        orgSlug: 'acme',
        versionId: pendingV2()!.id,
        auth: sessionAuth(otherId, 'admin'),
      }),
      403,
      'forbidden',
    );
  });
});
