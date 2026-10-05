import { requireUserId, supabase } from '@/lib/supabase';
import { toNumber } from '@/lib/utils';

/**
 * O1 — the manual opening balance for a year (`yearOpeningBalanceProvider`).
 *
 * ⚠️ The Flutter query is `select('amount').eq('year', year).maybeSingle()` with
 * **no `user_id` filter**, relying entirely on RLS (project_docs.md §3.3.1 #9).
 * We add the `user_id` filter so the read is correct even if RLS is loosened,
 * and keep `maybeSingle()` semantics by tolerating multiple rows.
 */
export async function fetchOpeningBalance(year: number): Promise<number> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let query = supabase.from('opening_balances').select('amount').eq('year', year);
  if (user) query = query.eq('user_id', user.id);

  const { data, error } = await query.limit(1).maybeSingle();
  if (error) throw error;
  return data ? toNumber(data.amount) : 0;
}

export interface OpeningBalanceInput {
  year: number;
  amount: number;
  description?: string | null;
}

/**
 * **Feature A** — the write path that does not exist in the Flutter app
 * (project_docs.md §5.1, §10 #17).
 *
 * Implemented as read-modify-write rather than `upsert`: `opening_balances` has
 * no unique index on `(user_id, year)`, so an `ON CONFLICT` upsert would fail.
 * `supabase/opening_balance_rls.sql` adds the index + RLS policies so this works
 * from the browser.
 */
export async function saveOpeningBalance({
  year,
  amount,
  description,
}: OpeningBalanceInput): Promise<void> {
  const userId = await requireUserId();

  const { data: existing, error: selectError } = await supabase
    .from('opening_balances')
    .select('id')
    .eq('user_id', userId)
    .eq('year', year)
    .limit(1)
    .maybeSingle();
  if (selectError) throw selectError;

  if (existing) {
    const { error } = await supabase
      .from('opening_balances')
      .update({ amount, description: description ?? null })
      .eq('id', existing.id);
    if (error) throw error;
    return;
  }

  const { error } = await supabase
    .from('opening_balances')
    .insert({ user_id: userId, year, amount, description: description ?? null });
  if (error) throw error;
}
