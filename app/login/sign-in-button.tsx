'use client';
import { useState } from 'react';
import { createSupabaseBrowserClient } from '@/lib/auth/supabase-client';

export function SignInButton() {
  const [loading, setLoading] = useState(false);

  async function signIn() {
    setLoading(true);
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: { redirectTo: `${window.location.origin}/auth/callback` },
    });
    if (error) setLoading(false);
  }

  return (
    <button onClick={signIn} disabled={loading} className="btn-primary w-full">
      {loading ? 'Redirecting…' : 'Continue with GitHub'}
    </button>
  );
}
