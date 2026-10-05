import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { User } from '@supabase/supabase-js';
import { supabase } from '@/lib/supabase';
import { qk } from '@/lib/queryKeys';
import { useAuth } from '@/features/auth/AuthProvider';
import { toast, toastError } from '@/stores/toastStore';
import type { Profile, ProfileInput } from '@/types';

export function normalizeProfile(row: Record<string, unknown>): Profile {
  return {
    id: String(row.id ?? ''),
    full_name: (row.full_name as string | null) ?? null,
    // ⚠️ `phone_no`, never `phone` (project_docs.md §3.3.1 #2).
    phone_no: (row.phone_no as string | null) ?? null,
    role: (row.role as string | null) ?? null,
    created_at: (row.created_at as string | undefined) ?? undefined,
  };
}

/**
 * R1 + R2 — read the profile, bootstrapping one on first login.
 *
 * `user_profile_provider.dart` auto-creates a row when the `select().single()`
 * finds none, with `role: 'user'` and `full_name ← user_metadata.full_name`
 * (project_docs.md §4.7).
 */
async function fetchOrBootstrapProfile(user: User): Promise<Profile> {
  const { data, error } = await supabase.from('profiles').select('*').eq('id', user.id).single();
  if (!error && data) return normalizeProfile(data);

  const metadataName = user.user_metadata?.full_name;
  const payload = {
    id: user.id,
    full_name: typeof metadataName === 'string' && metadataName.trim() ? metadataName : 'Unknown',
    phone_no: null,
    role: 'user',
  };

  const { data: created, error: insertError } = await supabase
    .from('profiles')
    .insert(payload)
    .select()
    .single();
  if (insertError) throw insertError;
  return normalizeProfile(created);
}

export function useProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.profile(user?.id ?? 'anonymous'),
    queryFn: () => fetchOrBootstrapProfile(user as User),
    enabled: Boolean(user),
  });
}

/**
 * The Flutter save was stubbed out (project_docs.md §3.5.5). Here it persists via
 * `upsert` on `id = auth.users.id`.
 */
export function useSaveProfile() {
  const { user } = useAuth();
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (input: ProfileInput) => {
      if (!user) throw new Error('Not authenticated');
      const { data, error } = await supabase
        .from('profiles')
        .upsert(
          {
            id: user.id,
            full_name: input.full_name?.trim() || null,
            phone_no: input.phone_no?.trim() || null,
            role: input.role?.trim() || null,
          },
          { onConflict: 'id' },
        )
        .select()
        .single();
      if (error) throw error;
      return normalizeProfile(data);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: qk.profile(user?.id ?? 'anonymous') });
      toast({ title: 'Profile saved', variant: 'success' });
    },
    onError: (error) => toastError('Could not save profile', (error as Error).message),
  });
}
