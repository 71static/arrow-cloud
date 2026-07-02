'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { approveChange, rejectChange, type ReviewResult } from '@/app/dashboard/governance-actions';

/** Approve / reject buttons for a pending version. Shown to admins+. */
export function ReviewActions({ orgSlug, versionId }: { orgSlug: string; versionId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function run(fn: () => Promise<ReviewResult>) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res.ok) router.refresh();
      else setError(res.error);
    });
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-rose-600">{error}</span>}
      <button
        disabled={pending}
        onClick={() => run(() => rejectChange(orgSlug, versionId))}
        className="btn-ghost h-8 px-3 text-xs"
      >
        Reject
      </button>
      <button
        disabled={pending}
        onClick={() => run(() => approveChange(orgSlug, versionId))}
        className="btn-primary h-8 px-3 text-xs"
      >
        Approve
      </button>
    </div>
  );
}
