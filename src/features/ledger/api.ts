import { supabase } from '@/lib/supabase';
import { SELECT } from '@/lib/constants';
import { toDateOnly } from '@/lib/date';
import { toNumber } from '@/lib/utils';
import { normalizeEntry } from '@/features/cashbook/api';
import { fetchAllAccounts } from '@/features/accounts/api';
import type { LedgerOpeningRow } from './ledgerReport';
import type { EntryType } from '@/types';

import { fetchPages } from '@/lib/fetchPages';

export async function fetchLedgerPeriod(from: string, to: string) {
  const [rows, allAccounts] = await Promise.all([
    fetchPages((start, end) =>
      supabase.from('entries').select(SELECT.entryWithAccountName, { count: 'exact' })
        .gte('date', from).lte('date', to).order('date').order('id').range(start, end),
    ),
    fetchAllAccounts(),
  ]);
  return { entries: rows.map(normalizeEntry), allAccounts };
}

export async function fetchLedgerOpening(from: Date): Promise<LedgerOpeningRow[]> {
  const rows = await fetchPages((start, end) =>
    supabase.from('entries')
      .select('account_id, amount, type, accounts(name)', { count: 'exact' })
      .lt('date', toDateOnly(from)).order('id').range(start, end),
  );
  return rows.map((row) => ({
    account_id: String(row.account_id ?? ''),
    amount: toNumber(row.amount),
    type: row.type as EntryType,
    accounts: row.accounts as { name?: string | null } | null,
  }));
}
