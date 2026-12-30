import { requireUserId, supabase } from '@/lib/supabase';
import { SELECT } from '@/lib/constants';
import { toDateOnly } from '@/lib/date';
import { toNumber } from '@/lib/utils';
import type { Entry, EntryInput, EntryType } from '@/types';

/** Coerce a PostgREST row into an `Entry` (`amount`/`date` can arrive oddly). */
export function normalizeEntry(row: Record<string, unknown>): Entry {
  return {
    id: String(row.id),
    date: String(row.date ?? ''),
    amount: toNumber(row.amount),
    type: (row.type as EntryType) ?? 'debit',
    category: (row.category as string | null) ?? null,
    description: (row.description as string | null) ?? null,
    account_id: String(row.account_id ?? ''),
    sub_account_id: (row.sub_account_id as string | null) ?? null,
    year_id: (row.year_id as string | null) ?? null,
    user_id: (row.user_id as string | undefined) ?? undefined,
    created_at: (row.created_at as string | undefined) ?? undefined,
    accounts: (row.accounts as { name?: string | null } | null) ?? null,
  };
}

/**
 * E1 — all entries for a year, newest first.
 *
 * String bounds `'$year-01-01'` / `'$year+1-01-01'` exactly as in
 * `entries_repository.dart:20-25`. There is **no** pagination anywhere in the
 * Flutter app (project_docs.md §3.5.6 #3).
 */
export async function fetchEntries(year: number): Promise<Entry[]> {
  const { data, error } = await supabase
    .from('entries')
    .select(SELECT.entryWithAccountName)
    .gte('date', `${year}-01-01`)
    .lt('date', `${year + 1}-01-01`)
    .order('date', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeEntry);
}

/** E6 — a single entry (ledger detail). */
export async function fetchEntryById(id: string): Promise<Entry | null> {
  const { data, error } = await supabase
    .from('entries')
    .select(SELECT.entryWithAccountName)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? normalizeEntry(data) : null;
}

function toPayload(input: EntryInput, userId: string) {
  return {
    user_id: userId,
    // `entries.date` is a `date` column — always send 'YYYY-MM-DD'.
    date: input.date,
    amount: input.amount,
    type: input.type,
    description: input.description?.trim() || null,
    account_id: input.account_id,
  };
}

/**
 * E3 — insert an entry.
 *
 * The Flutter repository resolves the sub-account into `account_id` and never
 * writes `sub_account_id` (project_docs.md §3.3.1 #4), and it swallows insert
 * errors (`entries_repository.dart:51-55`). Here we throw instead
 * (project_docs.md §3.5.6 #2) and always send a real `user_id`.
 */
export async function createEntry(input: EntryInput): Promise<Entry> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('entries')
    .insert(toPayload(input, userId))
    .select()
    .single();
  if (error) throw error;
  return normalizeEntry(data);
}

/** E4 — update an entry by id. */
export async function updateEntry(id: string, input: EntryInput): Promise<Entry> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('entries')
    .update(toPayload(input, userId))
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return normalizeEntry(data);
}

/** E5 / E7 — delete an entry by id. */
export async function deleteEntry(id: string): Promise<void> {
  const { error } = await supabase.from('entries').delete().eq('id', id);
  if (error) throw error;
}

/** E16 — bulk insert (spreadsheet import). Returns the number of rows sent. */
export async function insertEntriesBatch(rows: EntryInput[], userId: string): Promise<number> {
  if (rows.length === 0) return 0;
  const payload = rows.map((row) => ({
    user_id: userId,
    date: row.date,
    amount: row.amount,
    type: row.type,
    description: row.description?.trim() || null,
    account_id: row.account_id,
  }));
  const { error } = await supabase.from('entries').insert(payload);
  if (error) throw error;
  return payload.length;
}

/** E15 — entries inside a date window for the current user (import de-dupe). */
export async function fetchEntriesBetween(
  from: Date,
  to: Date,
  userId: string,
): Promise<Pick<Entry, 'id' | 'date' | 'amount' | 'type' | 'description' | 'account_id'>[]> {
  const { data, error } = await supabase
    .from('entries')
    .select('date, amount, type, description, account_id')
    .eq('user_id', userId)
    .gte('date', toDateOnly(from))
    .lt('date', toDateOnly(to))
    .order('date');
  if (error) throw error;
  return (data ?? []) as Pick<Entry, 'id' | 'date' | 'amount' | 'type' | 'description' | 'account_id'>[];
}
