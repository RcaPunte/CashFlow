import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { toDateOnly } from '@/lib/date';
import { useAccounts } from '@/features/accounts/hooks';
import { rootAccounts } from '@/features/accounts/accountTree';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { fetchLedgerOpening } from './api';
import { calendarPeriod, useLedgerPeriod } from './period';
import { selectLedger } from './ledgerTotals';
import { round2 } from '@/lib/utils';
import type { LedgerEntry } from '@/types';

export interface LedgerFilters {
  /** `''` = All Accounts (mirrors `selectedAccountId` in `ledger_screen.dart`). */
  accountId: string;
  from: Date;
  to: Date;
  viewMode: 'grouped' | 'flat';
  sortOrder: 'newest' | 'oldest';
}

export function defaultLedgerFilters(year: number): LedgerFilters {
  return { accountId: '', ...calendarPeriod(year), viewMode: 'flat', sortOrder: 'newest' };
}

export function useLedger(filters: LedgerFilters) {
  const report = useLedgerReportData(filters.from, filters.to);
  const accounts = useAccounts();
  const data = React.useMemo(
    () => accounts.data && report.data
      ? selectLedger(accounts.data, report.data, filters.accountId)
      : undefined,
    [accounts.data, report.data, filters.accountId],
  );
  return {
    data,
    isLoading: accounts.isLoading || report.isLoading,
    isError: accounts.isError || report.isError,
    error: accounts.error ?? report.error,
    refetch: () => Promise.all([accounts.refetch(), report.refetch()]),
  };
}

export function useLedgerOpening(from: Date, enabled: boolean) {
  return useQuery({
    queryKey: ['ledger', 'opening', toDateOnly(from)],
    queryFn: () => fetchLedgerOpening(from),
    enabled,
  });
}

export function useLedgerReportData(from: Date, to: Date, enabled = true, includeHistory = true) {
  const period = useLedgerPeriod(from, to, enabled);
  const opening = useLedgerOpening(from, enabled && includeHistory);
  const data = React.useMemo(
    () => period.data && (!includeHistory || opening.data)
      ? { ...period.data, openingRows: includeHistory ? opening.data ?? [] : [] }
      : undefined,
    [period.data, opening.data, includeHistory],
  );
  return {
    data,
    isLoading: period.isLoading || (includeHistory && opening.isLoading),
    isError: period.isError || (includeHistory && opening.isError),
    error: period.error ?? (includeHistory ? opening.error : null),
    refetch: () => Promise.all([period.refetch(), includeHistory && opening.refetch()]),
  };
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
    running = round2(running + (entry.type === 'debit' ? entry.amount : -entry.amount));
    return { entry, running };
  });

  const totalReceipts = entries
    .filter((e) => e.type === 'debit')
    .reduce((sum, e) => sum + e.amount, 0);
  const totalExpenses = entries
    .filter((e) => e.type === 'credit')
    .reduce((sum, e) => sum + e.amount, 0);

  const rows = sortOrder === 'newest' ? rowsAscending.slice().reverse() : rowsAscending;

  return { rows, closing: running, totalReceipts: round2(totalReceipts), totalExpenses: round2(totalExpenses) };
}
