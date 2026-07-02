'use client';
import { useState, useTransition } from 'react';
import { createSupabaseBrowserClient } from '@/lib/auth/supabase-client';
import { acceptInviteAction } from '@/app/dashboard/members-actions';

export function AcceptButton({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function accept() {
    setError(null);
    start(async () => {
      const res = await acceptInviteAction(token);
      // On success the action redirects; it only returns a value on failure.
      if (res && !res.ok) setError(res.error);
    });
  }

  return (
    <div>
      <button onClick={accept} disabled={pending} className="btn-primary w-full">
        {pending ? 'Joining…' : 'Accept invitation'}
      </button>
      {error && <p className="mt-3 text-sm text-red-600">{error}</p>}
    </div>
  );
}

export function InviteSignIn({ token }: { token: string }) {
  const [loading, setLoading] = useState(false);

  async function signIn() {
    setLoading(true);
    const supabase = createSupabaseBrowserClient();
    const next = encodeURIComponent(`/invite/${token}`);
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: `${window.location.origin}/auth/callback?next=${next}` },
    });
    if (error) setLoading(false);
  }

  return (
    <button onClick={signIn} disabled={loading} className="btn-primary w-full">
      {loading ? 'Redirecting…' : 'Continue with GitHub'}
    </button>
  );
}
