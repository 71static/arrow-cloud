import Link from 'next/link';
import { ArrowMark } from '@/components/brand';
import { SignOutButton } from '@/components/sign-out-button';
import type { CurrentUser } from '@/lib/auth/session';

export function TopBar({ user }: { user: CurrentUser }) {
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-5xl items-center justify-between px-6 py-3">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold">
          <ArrowMark className="h-5 w-5 text-accent" />
          Arrow Cloud
        </Link>
        <div className="flex items-center gap-4">
          <span className="text-sm text-muted">{user.name ?? user.email}</span>
          <SignOutButton />
        </div>
      </div>
    </header>
  );
}
