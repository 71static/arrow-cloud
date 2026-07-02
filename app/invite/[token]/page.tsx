import Link from 'next/link';
import { db } from '@/lib/db';
import { getCurrentUser } from '@/lib/auth/session';
import { prismaMembersStore } from '@/lib/members-store';
import { ArrowMark } from '@/components/brand';
import { AcceptButton, InviteSignIn } from './accept-invite';

export const dynamic = 'force-dynamic';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="grid min-h-dvh place-items-center px-6">
      <div className="card w-full max-w-sm p-8 text-center">
        <Link href="/" className="inline-flex items-center gap-2 font-semibold">
          <ArrowMark className="h-6 w-6 text-accent" />
          Arrow Cloud
        </Link>
        {children}
      </div>
    </main>
  );
}

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const inv = await prismaMembersStore(db).findInvitationByToken(token);

  if (!inv) {
    return (
      <Shell>
        <h1 className="mt-6 text-lg font-semibold">Invite not found</h1>
        <p className="mt-2 text-sm text-muted">This link is invalid or has been removed.</p>
      </Shell>
    );
  }
  if (inv.status !== 'pending') {
    return (
      <Shell>
        <h1 className="mt-6 text-lg font-semibold">Invite already used</h1>
        <p className="mt-2 text-sm text-muted">This invite has already been accepted or revoked.</p>
      </Shell>
    );
  }
  if (inv.expiresAt.getTime() < Date.now()) {
    return (
      <Shell>
        <h1 className="mt-6 text-lg font-semibold">Invite expired</h1>
        <p className="mt-2 text-sm text-muted">Ask {inv.orgName} for a fresh invite link.</p>
      </Shell>
    );
  }

  const user = await getCurrentUser();
  const mismatch = user && user.email.toLowerCase() !== inv.email.toLowerCase();

  return (
    <Shell>
      <h1 className="mt-6 text-xl font-semibold tracking-tight">Join {inv.orgName}</h1>
      <p className="mt-2 flex items-center justify-center gap-2 text-sm text-muted">
        Invited to <b className="text-ink">@{inv.orgSlug}</b> as{' '}
        <span className="pill capitalize">{inv.role}</span>
      </p>

      <div className="mt-6">
        {!user ? (
          <>
            <InviteSignIn token={token} />
            <p className="mt-3 text-xs text-muted">
              Sign in with the GitHub account for {inv.email}.
            </p>
          </>
        ) : mismatch ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
            This invite is for <b>{inv.email}</b>, but you&rsquo;re signed in as <b>{user.email}</b>
            . Sign out and use the invited account.
          </p>
        ) : (
          <>
            <AcceptButton token={token} />
            <p className="mt-3 text-xs text-muted">Signed in as {user.email}.</p>
          </>
        )}
      </div>
    </Shell>
  );
}
