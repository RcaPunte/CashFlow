import { createClient } from '@supabase/supabase-js';
import { env } from './env';

/**
 * The single Supabase client for the whole app.
 *
 * Auth config mirrors the Dart behaviour (`supabase_flutter` persists the
 * session); on web `supabase-js` persists to `localStorage`. There is no
 * RPC / Edge Function / Realtime / Storage usage anywhere in the app
 * (project_docs.md §3.5, §10 #20) — only PostgREST + GoTrue.
 */
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

/**
 * Resolve the current user id or throw.
 *
 * The Flutter code writes `auth.currentUser?.id ?? ''` into `user_id` columns,
 * which raises `invalid input syntax for type uuid: ""` (project_docs.md §3.5.6).
 * Always resolve the user *before* building an insert payload.
 */
export async function requireUserId(): Promise<string> {
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error) throw error;
  if (!user) throw new Error('Not authenticated');
  return user.id;
}
