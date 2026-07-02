'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { setChangeReview } from '@/app/dashboard/governance-actions';

export function ChangeReviewToggle({
  orgSlug,
  initial,
  disabled,
}: {
  orgSlug: string;
  initial: boolean;
  disabled?: boolean;
}) {
  const router = useRouter();
  const [on, setOn] = useState(initial);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function toggle() {
    if (disabled) return;
    const next = !on;
    setError(null);
    setOn(next); // optimistic
    start(async () => {
      const res = await setChangeReview(orgSlug, next);
      if (!res.ok) {
        setOn(!next); // revert
        setError(res.error);
      } else {
        router.refresh();
      }
    });
  }

  return (
    <div>
      <button
        role="switch"
        aria-checked={on}
        disabled={disabled || pending}
        onClick={toggle}
        className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
          on ? 'bg-accent' : 'bg-gray-300'
        } ${disabled ? 'cursor-not-allowed opacity-50' : ''}`}
      >
        <span
          className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
            on ? 'translate-x-5' : 'translate-x-0.5'
          }`}
        />
      </button>
      {error && <p className="mt-2 text-sm text-rose-600">{error}</p>}
    </div>
  );
}
