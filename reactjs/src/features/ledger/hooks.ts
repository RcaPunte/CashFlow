import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { monthEnd, monthStart, toDateOnly } from '@/lib/date';
import { useAccounts } from '@/features/accounts/hooks';
import { rootAccounts } from '@/features/accounts/accountTree';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { fetchLedger } from './api';
import type { LedgerEntry } from '@/types';

export interface LedgerFilters {
  /** `''` = All Accounts (mirrors `selectedAccountId` in `ledger_screen.dart`). */
  accountId: string;
  from: Date;
  to: Date;
  viewMode: 'grouped' | 'flat';
  sortOrder: 'newest' | 'oldest';
}

/** Default range is the current month, exactly like the Flutter controller. */
export function defaultLedgerFilters(): LedgerFilters {
  const now = new Date();
  return {
    accountId: '',
    from: monthStart(now.getFullYear(), now.getMonth() + 1),
    to: monthEnd(now.getFullYear(), now.getMonth() + 1),
    viewMode: 'flat',
    sortOrder: 'newest',
  };
}

export function useLedger(filters: LedgerFilters) {
  return useQuery({
    queryKey: [
      'ledger',
      toDateOnly(filters.from),
      toDateOnly(filters.to),
      filters.accountId || 'all',
    ],
    queryFn: () =>
      fetchLedger({
        from: filters.from,
        to: filters.to,
        accountId: filters.accountId || null,
      }),
  });
}

/**
 * Account dropdown: accounts for the selected year filtered to roots, with
 * "All Accounts" (id `''`) prepended — `accountListProvider` (§4.3).
 */
export function useLedgerAccountOptions() {
  const year = useSelectedYear();
  const query = useAccounts(year);
  const options = React.useMemo(() => rootAccounts(query.data ?? []), [query.data]);
  return { ...query, options };
}

export interface LedgerRow {
  entry: LedgerEntry;
  running: number;
}

/** Attach a running balance, ordered the same way the Flutter screen renders it. */
export function withRunningBalance(
  entries: readonly LedgerEntry[],
  openingBalance: number,
  sortOrder: 'newest' | 'oldest',
): { rows: LedgerRow[]; closing: number; totalReceipts: number; totalExpenses: number } {
  const ascending = entries
    .slice()
    .sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));

  let running = openingBalance;
  const rowsAscending = ascending.map((entry) => {
    running += entry.type === 'debit' ? entry.amount : -entry.amount;
    return { entry, running };
  });

  const totalReceipts = entries
    .filter((e) => e.type === 'debit')
    .reduce((sum, e) => sum + e.amount, 0);
  const totalExpenses = entries
    .filter((e) => e.type === 'credit')
    .reduce((sum, e) => sum + e.amount, 0);

  const rows = sortOrder === 'newest' ? rowsAscending.slice().reverse() : rowsAscending;

  return { rows, closing: running, totalReceipts, totalExpenses };
}
