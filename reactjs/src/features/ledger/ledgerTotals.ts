import type { Account, AccountTotals, LedgerEntry, LedgerResult } from '@/types';
import { aggregateTotals, selfAndDescendantIds } from '@/features/accounts/accountTree';
import { round2 } from '@/lib/utils';
import { mapLedgerAccounts, type LedgerOpeningRow } from './ledgerReport';

interface Period {
  entries: readonly LedgerEntry[];
  allAccounts: readonly Account[];
}

export function accountTotals(accounts: readonly Account[], period: Period) {
  const { rangeEntries } = mapLedgerAccounts(accounts, period.allAccounts, period.entries);
  const raw: Record<string, AccountTotals> = {};
  let receipts = 0;
  let expenses = 0;
  // Grand totals count postings, never the subtotals displayed on parent rows.
  for (const { entry, accountId } of rangeEntries) {
    const bucket = raw[accountId] ??= { in: 0, out: 0 };
    if (entry.type === 'debit') {
      bucket.in += entry.amount;
      receipts += entry.amount;
    } else {
      bucket.out += entry.amount;
      expenses += entry.amount;
    }
  }
  return { totals: aggregateTotals(accounts, raw), receipts: round2(receipts), expenses: round2(expenses) };
}

export function selectLedger(
  accounts: readonly Account[],
  period: Period & { openingRows: readonly LedgerOpeningRow[] },
  accountId: string,
): LedgerResult {
  const { rangeEntries, opening } = mapLedgerAccounts(
    accounts, period.allAccounts, period.entries, period.openingRows,
  );
  const ids = accountId ? new Set(selfAndDescendantIds(accounts, accountId)) : null;
  let openingBalance = 0;
  for (const [id, amount] of opening) {
    if (!ids || ids.has(id)) openingBalance += round2(amount);
  }
  return {
    openingBalance: round2(openingBalance),
    entries: rangeEntries.filter(row => !ids || ids.has(row.accountId)).map(row => row.entry),
  };
}
