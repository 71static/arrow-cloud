'use client';
import { createBrowserClient } from '@supabase/ssr';

/**
 * Supabase client for the browser. Uses the public anon key (inlined at build
 * time via NEXT_PUBLIC_*); never the service-role key.
 */
export function createSupabaseBrowserClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL as string,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY as string,
  );
}
