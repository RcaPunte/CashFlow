import type { User } from '@supabase/supabase-js';

/**
 * The app writes `user_metadata.full_name ?? email` into `budgets.approved_by`
 * and uses it as the default `profiles.full_name` on first-login bootstrap
 * (project_docs.md §4.7, §4.5).
 */
export function deriveDisplayName(user: User | null | undefined): string {
  if (!user) return '';
  const fromMetadata = user.user_metadata?.full_name;
  if (typeof fromMetadata === 'string' && fromMetadata.trim()) {
    return fromMetadata.trim();
  }
  const fromMetadataName = user.user_metadata?.name;
  if (typeof fromMetadataName === 'string' && fromMetadataName.trim()) {
    return fromMetadataName.trim();
  }
  return user.email ?? 'Unknown';
}

/** Initials for the avatar chip. */
export function initialsFor(user: User | null | undefined): string {
  const name = deriveDisplayName(user);
  if (!name) return '?';
  const parts = name.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
