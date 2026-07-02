'use client';
import { useState, useTransition } from 'react';
import { openPortal, startCheckout, type BillingResult } from './actions';

export function BillingButtons({
  orgSlug,
  hasSubscription,
}: {
  orgSlug: string;
  hasSubscription: boolean;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function go(fn: () => Promise<BillingResult>) {
    setError(null);
    start(async () => {
      const res = await fn();
      if (res.url) window.location.href = res.url;
      else if (res.error) setError(res.error);
    });
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <button
          disabled={pending}
          onClick={() => go(() => startCheckout(orgSlug, 'team'))}
          className="btn-primary"
        >
          Upgrade to Team
        </button>
        <button
          disabled={pending}
          onClick={() => go(() => startCheckout(orgSlug, 'business'))}
          className="btn-ghost"
        >
          Upgrade to Business
        </button>
        {hasSubscription && (
          <button
            disabled={pending}
            onClick={() => go(() => openPortal(orgSlug))}
            className="btn-ghost"
          >
            Manage billing
          </button>
        )}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
