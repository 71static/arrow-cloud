'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  changeRoleAction,
  inviteMemberAction,
  removeMemberAction,
  revokeInviteAction,
} from '@/app/dashboard/members-actions';

export interface MemberView {
  userId: string;
  name: string | null;
  email: string;
  role: string;
}
export interface InviteView {
  id: string;
  email: string;
  role: string;
  expiresAt: string;
}

const ALL_ROLES = ['member', 'maintainer', 'admin', 'owner'] as const;

export function MembersManager({
  orgSlug,
  members,
  invites,
  canManage,
  isOwner,
  currentUserId,
}: {
  orgSlug: string;
  members: MemberView[];
  invites: InviteView[];
  canManage: boolean;
  isOwner: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('member');
  const [inviteLink, setInviteLink] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const roleOptions = isOwner ? ALL_ROLES : ALL_ROLES.filter((r) => r !== 'owner');
  const selectCls =
    'rounded-lg border border-line bg-surface px-2 py-1 text-sm capitalize outline-none focus:border-accent disabled:opacity-50';

  function invite(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInviteLink(null);
    start(async () => {
      const res = await inviteMemberAction(orgSlug, { email, role });
      if (res.ok) {
        setInviteLink(res.link);
        setEmail('');
        router.refresh();
      } else {
        setError(res.error);
      }
    });
  }

  function setMemberRole(userId: string, newRole: string) {
    setError(null);
    start(async () => {
      const res = await changeRoleAction(orgSlug, userId, newRole);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  }

  function remove(userId: string, label: string) {
    if (!window.confirm(`Remove ${label} from this organization?`)) return;
    setError(null);
    start(async () => {
      const res = await removeMemberAction(orgSlug, userId);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  }

  function revoke(id: string) {
    setError(null);
    start(async () => {
      const res = await revokeInviteAction(orgSlug, id);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  }

  return (
    <div className="space-y-8">
      {canManage && (
        <form onSubmit={invite} className="card space-y-3 p-5">
          <h2 className="font-semibold">Invite a teammate</h2>
          <div className="flex flex-col gap-3 sm:flex-row">
            <input
              type="email"
              required
              placeholder="teammate@company.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input flex-1"
            />
            <select
              value={role}
              onChange={(e) => setRole(e.target.value)}
              className={`${selectCls} sm:w-40`}
            >
              {roleOptions.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button type="submit" disabled={pending || !email} className="btn-primary">
              Create invite
            </button>
          </div>
          <p className="text-xs text-muted">
            Generates a one-time link scoped to that email. They sign in with GitHub to join.
          </p>
        </form>
      )}

      {inviteLink && (
        <div className="card border-accent/40 bg-accent/5 p-5">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Invite link ready</h3>
            <button
              onClick={() => {
                void navigator.clipboard.writeText(inviteLink);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="btn-ghost"
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="mt-1 text-sm text-muted">
            Send this to your teammate — it works once and expires in 7 days.
          </p>
          <pre className="mono mt-3 overflow-x-auto rounded-lg bg-white p-3 text-sm">
            {inviteLink}
          </pre>
        </div>
      )}

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div>
        <h2 className="mb-3 text-sm font-medium text-muted">Members · {members.length}</h2>
        <div className="card divide-y divide-line">
          {members.map((m) => {
            const editable = canManage && (isOwner || m.role !== 'owner');
            return (
              <div key={m.userId} className="flex items-center justify-between gap-4 px-5 py-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{m.name ?? m.email}</span>
                    {m.userId === currentUserId && <span className="pill">you</span>}
                  </div>
                  {m.name && <div className="truncate text-xs text-muted">{m.email}</div>}
                </div>
                <div className="flex shrink-0 items-center gap-3">
                  {editable ? (
                    <>
                      <select
                        value={m.role}
                        disabled={pending}
                        onChange={(e) => setMemberRole(m.userId, e.target.value)}
                        className={selectCls}
                      >
                        {roleOptions.map((r) => (
                          <option key={r} value={r}>
                            {r}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={() => remove(m.userId, m.name ?? m.email)}
                        disabled={pending}
                        className="text-sm text-red-600 hover:underline"
                      >
                        Remove
                      </button>
                    </>
                  ) : (
                    <span className="pill capitalize">{m.role}</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {canManage && invites.length > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-medium text-muted">Pending invites</h2>
          <div className="card divide-y divide-line">
            {invites.map((iv) => (
              <div key={iv.id} className="flex items-center justify-between px-5 py-3">
                <div>
                  <div className="font-medium">{iv.email}</div>
                  <div className="mono mt-0.5 text-xs text-muted">
                    {iv.role} · expires {new Date(iv.expiresAt).toLocaleDateString()}
                  </div>
                </div>
                <button
                  onClick={() => revoke(iv.id)}
                  disabled={pending}
                  className="text-sm text-red-600 hover:underline"
                >
                  Revoke
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
