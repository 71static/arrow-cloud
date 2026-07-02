import 'server-only';
import { cache } from 'react';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/auth/supabase-server';
import { db } from '@/lib/db';

export interface CurrentUser {
  id: string;
  email: string;
  name: string | null;
  avatarUrl: string | null;
}

/**
 * The signed-in user, or null. On first sight we mirror the Supabase auth user
 * into our `User` table (id = Supabase uuid) so the rest of the app can foreign-
 * key against it. Wrapped in React `cache` to run once per request.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const email = user.email ?? '';
  const meta = user.user_metadata ?? {};
  const name = (meta.full_name ?? meta.name ?? null) as string | null;
  const avatarUrl = (meta.avatar_url ?? meta.picture ?? null) as string | null;

  const row = await db.user.upsert({
    where: { id: user.id },
    create: { id: user.id, email, name, avatarUrl },
    update: { email, name, avatarUrl },
  });

  return { id: row.id, email: row.email, name: row.name, avatarUrl: row.avatarUrl };
});

/** Require a signed-in user or bounce to login. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  return user;
}
