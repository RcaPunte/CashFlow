import { fetchPages } from '@/lib/fetchPages';
import { requireUserId, supabase } from '@/lib/supabase';
import { SELECT } from '@/lib/constants';
import { toNumberOrNull } from '@/lib/utils';
import { sortAccountsForList } from './accountTree';
import type { Account, AccountInput, AccountType, LimitPeriod } from '@/types';

/** Coerce a PostgREST row into an `Account` (numeric columns can arrive as strings). */
export function normalizeAccount(row: Record<string, unknown>): Account {
  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    description: (row.description as string | null) ?? null,
    account_type: ((row.account_type as string | null) ?? 'custom') as AccountType,
    limit_amount: toNumberOrNull(row.limit_amount),
    limit_period: (row.limit_period as LimitPeriod | null) ?? null,
    parent_account_id: (row.parent_account_id as string | null) ?? null,
    year: toNumberOrNull(row.year),
    year_id: (row.year_id as string | null) ?? null,
    user_id: String(row.user_id ?? ''),
    created_at: (row.created_at as string | undefined) ?? undefined,
  };
}

/**
 * A1 / A2 / A3 — accounts for the selected year, parents first then by name
 * (`accountsListProvider`, `accountListProvider`).
 */
export async function fetchAccounts(year: number): Promise<Account[]> {
  const data = await fetchPages((start, end) =>
    supabase.from('accounts').select(SELECT.accountSelect, { count: 'exact' })
      .eq('year', year).order('id').range(start, end),
  );
  return sortAccountsForList(data.map(normalizeAccount));
}

/** A5 / A7 — every account, name ascending (import name resolution). */
export async function fetchAllAccounts(): Promise<Account[]> {
  const data = await fetchPages((start, end) =>
    supabase.from('accounts').select(SELECT.accountSelect, { count: 'exact' })
      .order('name').order('id').range(start, end),
  );
  return data.map(normalizeAccount);
}

/** A8 — ids of the direct children of `parentId`. */
export async function fetchChildAccountIds(parentId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from('accounts')
    .select('id')
    .eq('parent_account_id', parentId);
  if (error) throw error;
  return (data ?? []).map((row) => String(row.id));
}

export async function fetchAccountById(id: string): Promise<Account | null> {
  const { data, error } = await supabase.from('accounts').select(SELECT.accountSelect).eq('id', id).maybeSingle();
  if (error) throw error;
  return data ? normalizeAccount(data) : null;
}

function toPayload(input: AccountInput, userId: string) {
  return {
    user_id: userId,
    name: input.name.trim(),
    description: input.description?.trim() || null,
    account_type: input.account_type,
    limit_amount: input.limit_amount ?? null,
    limit_period: input.limit_period ?? null,
    parent_account_id: input.parent_account_id || null,
    year: input.year,
  };
}

/**
 * A9 / A10 — create an account.
 *
 * Always sends `user_id` (`accounts.user_id` is NOT NULL and `AccountModel.toMap()`
 * omits it — project_docs.md §3.3.1 #10) and always sends `year`, which
 * `account_add_screen.dart` forgot to do.
 */
export async function createAccount(input: AccountInput): Promise<Account> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('accounts')
    .insert(toPayload(input, userId))
    .select()
    .single();
  if (error) throw error;
  return normalizeAccount(data);
}

/** A12 — update an account by id. */
export async function updateAccount(id: string, input: AccountInput): Promise<Account> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('accounts')
    .update(toPayload(input, userId))
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return normalizeAccount(data);
}

/**
 * A13 — delete an account.
 *
 * `budget_items.account_id` and `entries.account_id` both reference `accounts(id)`
 * with no `ON DELETE CASCADE`, so we first clear the budget assignments that
 * `account_edit_screen.dart` would have removed (I7) to avoid a hard FK failure.
 * Entries still block the delete — the error surfaces to the toast layer.
 */
export async function deleteAccount(id: string): Promise<void> {
  const { error: itemsError } = await supabase.from('budget_items').delete().eq('account_id', id);
  if (itemsError) throw itemsError;

  const { error } = await supabase.from('accounts').delete().eq('id', id);
  if (error) {
    if (error.code === '23503') {
      throw new Error(
        'This account still has cash-book entries. Delete or move those entries first.',
      );
    }
    throw error;
  }
}
