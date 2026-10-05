import { supabase } from '@/lib/supabase';
import { SELECT } from '@/lib/constants';
import { toDateOnly } from '@/lib/date';
import { normalizeEntry } from '@/features/cashbook/api';
import type { LedgerEntry, LedgerResult } from '@/types';

/**
 * Port of `ledger/controller/ledger_controller.dart:_fetchLedger` (§4.3).
 *
 * 1. If an account is selected, include its children
 *    (`accounts.parent_account_id = selectedId`).
 * 2. **Opening balance** = Σ `debit` − Σ `credit` for entries strictly *before*
 *    `from`, optionally filtered to those account ids. The manual year opening
 *    balance is **not** added here (the dashboard adds it; the ledger uses pure
 *    entries-before-date).
 * 3. **Range entries** = entries in `[from, to]` with `select('*, accounts(name)')`.
 */
export async function fetchLedger({
  from,
  to,
  accountId,
}: {
  from: Date;
  to: Date;
  accountId?: string | null;
}): Promise<LedgerResult> {
  const accountIds: string[] = [];
  if (accountId) {
    accountIds.push(accountId);
    const { data: children, error: childError } = await supabase
      .from('accounts')
      .select('id')
      .eq('parent_account_id', accountId);
    if (childError) throw childError;
    for (const child of children ?? []) accountIds.push(String(child.id));
  }

  let beforeQuery = supabase
    .from('entries')
    .select('amount, type')
    .lt('date', toDateOnly(from));
  if (accountIds.length) beforeQuery = beforeQuery.in('account_id', accountIds);

  const { data: before, error: beforeError } = await beforeQuery;
  if (beforeError) throw beforeError;

  const openingBalance = (before ?? []).reduce(
    (sum, row) => sum + (row.type === 'debit' ? Number(row.amount) : -Number(row.amount)),
    0,
  );

  let rangeQuery = supabase
    .from('entries')
    .select(SELECT.entryWithAccountName)
    .gte('date', toDateOnly(from))
    .lte('date', toDateOnly(to));
  if (accountIds.length) rangeQuery = rangeQuery.in('account_id', accountIds);

  const { data: rows, error: rangeError } = await rangeQuery.order('date');
  if (rangeError) throw rangeError;

  return {
    openingBalance,
    entries: (rows ?? []).map(normalizeEntry) as LedgerEntry[],
  };
}
