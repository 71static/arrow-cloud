import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ArrowMark } from '@/components/brand';
import { getCurrentUser } from '@/lib/auth/session';
import { SignInButton } from './sign-in-button';

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const user = await getCurrentUser();
  if (user) redirect('/dashboard');
  const { error } = await searchParams;

  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="card w-full max-w-sm p-8 text-center">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold">
          <ArrowMark className="h-6 w-6 text-accent" />
          Arrow Cloud
        </Link>
        <h1 className="mt-6 text-xl font-semibold tracking-tight">Sign in</h1>
        <p className="mt-2 text-sm text-muted">
          GitHub is the right default for a dev tool. We only read your profile and email.
        </p>
        {error && (
          <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            Sign-in failed. Please try again.
          </p>
        )}
        <div className="mt-6">
          <SignInButton />
        </div>
      </div>
    </main>
  );
}
