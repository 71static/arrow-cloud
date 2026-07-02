'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createTokenAction, revokeTokenAction } from '@/app/dashboard/actions';

const SCOPE_OPTIONS = [
  { value: 'registry:read', desc: 'Resolve private systems' },
  { value: 'registry:write', desc: 'Publish new versions (maintainer+)' },
  { value: 'ingest:write', desc: 'Send check-run analytics' },
] as const;

export interface TokenView {
  id: string;
  name: string;
  scopes: string[];
  lastUsedAt: string | null;
  createdAt: string;
  revokedAt: string | null;
  isService: boolean;
}

export function TokenManager({
  orgSlug,
  tokens,
  canManage,
}: {
  orgSlug: string;
  tokens: TokenView[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState<string[]>(['registry:read', 'ingest:write']);
  const [created, setCreated] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  function toggle(s: string) {
    setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  }

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreated(null);
    start(async () => {
      const res = await createTokenAction(orgSlug, { name, scopes });
      if (res.ok) {
        setCreated(res.token);
        setName('');
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  }

  function revoke(id: string) {
    if (!window.confirm('Revoke this token? Any CI using it will stop working.')) return;
    start(async () => {
      await revokeTokenAction(orgSlug, id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {canManage && (
        <form onSubmit={submit} className="card space-y-4 p-5">
          <h2 className="font-semibold">Create a token</h2>
          <div>
            <label className="label" htmlFor="token-name">
              Name
            </label>
            <input
              id="token-name"
              className="input"
              placeholder="ci-publish"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <span className="label">Scopes</span>
            <div className="space-y-2">
              {SCOPE_OPTIONS.map((s) => (
                <label key={s.value} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={scopes.includes(s.value)}
                    onChange={() => toggle(s.value)}
                  />
                  <span>
                    <span className="mono">{s.value}</span>
                    <span className="ml-2 text-muted">{s.desc}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
          {error && <p className="text-sm text-red-600">{error}</p>}
          <button type="submit" disabled={pending || scopes.length === 0} className="btn-primary">
            {pending ? 'Creating…' : 'Create token'}
          </button>
        </form>
      )}

      {created && (
        <div className="card border-accent/40 bg-accent/5 p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Copy your token now</h3>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(created);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="btn-ghost"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">
            This is the only time it&rsquo;s shown. Store it as{' '}
            <span className="mono">ARROW_TOKEN</span>.
          </p>
          <pre className="mono mt-3 overflow-x-auto rounded-lg bg-white p-3 text-sm">{created}</pre>
        </div>
      )}

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Active tokens</h2>
        {!canManage && (
          <p className="mb-3 text-sm text-muted">
            You need the maintainer role or higher to create or revoke tokens.
          </p>
        )}
        <div className="card divide-y divide-line">
          {tokens.length === 0 && (
            <div className="px-5 py-4 text-sm text-muted">No tokens yet.</div>
          )}
          {tokens.map((t) => (
            <div key={t.id} className="flex items-center justify-between px-5 py-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-medium">{t.name}</span>
                  {t.isService && <span className="pill">CI</span>}
                  {t.revokedAt && <span className="pill text-red-600">revoked</span>}
                </div>
                <div className="mono mt-1 text-xs text-muted">{t.scopes.join('  ')}</div>
              </div>
              <div className="flex items-center gap-4 text-xs text-muted">
                <span>
                  last used {t.lastUsedAt ? new Date(t.lastUsedAt).toLocaleDateString() : 'never'}
                </span>
                {canManage && !t.revokedAt && (
                  <button onClick={() => revoke(t.id)} className="text-red-600 hover:underline">
                    Revoke
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
