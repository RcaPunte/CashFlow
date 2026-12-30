import * as React from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateEntryData, invalidateOpeningBalance, qk } from '@/lib/queryKeys';
import { parseDateOnly } from '@/lib/date';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { useCashbookFilterStore } from '@/stores/cashbookFilterStore';
import { toast, toastError } from '@/stores/toastStore';
import { createEntry, deleteEntry, fetchEntries, updateEntry } from './api';
import { fetchOpeningBalance, saveOpeningBalance } from './openingBalanceApi';
import {
  computeAnnualChart,
  computeMonthlySummary,
  computeMonthlyTotals,
  groupEntriesByMonth,
  sortedMonthKeysDesc,
  type MonthTotals,
  type MonthlyChartItem,
  type MonthlySummary,
} from './monthlySummary';
import type { CashbookFilter, Entry, EntryInput, SortOption } from '@/types';

const SORTERS: Record<SortOption, (a: Entry, b: Entry) => number> = {
  date_asc: (a, b) => a.date.localeCompare(b.date),
  date_desc: (a, b) => b.date.localeCompare(a.date),
  amount_asc: (a, b) => a.amount - b.amount,
  amount_desc: (a, b) => b.amount - a.amount,
  desc_asc: (a, b) => (a.description ?? '').localeCompare(b.description ?? ''),
  desc_desc: (a, b) => (b.description ?? '').localeCompare(a.description ?? ''),
};

/**
 * Port of the client-side filter/sort block in `cash_book_controller.dart:21-68`
 * (the app fetches a whole year and filters in memory — project_docs.md §3.5.6 #3).
 */
export function applyCashbookFilter(entries: readonly Entry[], filter: CashbookFilter): Entry[] {
  let result = entries.slice();

  if (filter.type !== 'all') {
    result = result.filter((entry) => entry.type === filter.type);
  }

  if (filter.fromDate) {
    const from = filter.fromDate.getTime();
    result = result.filter((entry) => parseDateOnly(entry.date).getTime() >= from);
  }

  if (filter.toDate) {
    const to = filter.toDate.getTime();
    result = result.filter((entry) => parseDateOnly(entry.date).getTime() <= to);
  }

  const query = filter.search.trim().toLowerCase();
  if (query) {
    result = result.filter((entry) => {
      const description = (entry.description ?? '').toLowerCase();
      const amount = String(entry.amount ?? '');
      return description.includes(query) || amount.includes(query);
    });
  }

  return result.sort(SORTERS[filter.sort] ?? SORTERS.date_desc);
}

/** E1 — the raw year of entries. */
export function useEntries(year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  return useQuery({
    queryKey: qk.entries(effectiveYear),
    queryFn: () => fetchEntries(effectiveYear),
  });
}

/** Entries with the cash-book list filter + sort applied. */
export function useFilteredEntries(year?: number) {
  const query = useEntries(year);
  const filter = useCashbookFilterStore();

  const entries = React.useMemo(
    () => applyCashbookFilter(query.data ?? [], filter),
    // `filter` is a stable store object whose identity changes on every setter.
    [query.data, filter],
  );

  return { ...query, entries };
}

/** `groupedEntriesProvider` — `'YYYY-MM'` → entries, newest month first. */
export function useGroupedEntries(year?: number) {
  const query = useEntries(year);
  const groups = React.useMemo(() => groupEntriesByMonth(query.data ?? []), [query.data]);
  const keys = React.useMemo(() => sortedMonthKeysDesc(groups), [groups]);
  return { ...query, groups, keys };
}

/** `yearOpeningBalanceProvider` (O1 read path + Feature A writes). */
export function useOpeningBalance(year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  return useQuery({
    queryKey: qk.openingBalance(effectiveYear),
    queryFn: () => fetchOpeningBalance(effectiveYear),
  });
}

/** `monthlyTotalsProvider` — running totals chained from the year opening balance. */
export function useMonthlyTotals(year?: number) {
  const entriesQuery = useEntries(year);
  const openingQuery = useOpeningBalance(year);

  const totals = React.useMemo((): Record<string, MonthTotals> => {
    if (!entriesQuery.data || openingQuery.data == null) return {};
    return computeMonthlyTotals(entriesQuery.data, openingQuery.data);
  }, [entriesQuery.data, openingQuery.data]);

  return {
    totals,
    isLoading: entriesQuery.isLoading || openingQuery.isLoading,
    isError: entriesQuery.isError || openingQuery.isError,
    error: entriesQuery.error ?? openingQuery.error,
    refetch: () => {
      void entriesQuery.refetch();
      void openingQuery.refetch();
    },
  };
}

/** `annualChartProvider` — 12 monthly items for the dashboard. */
export function useAnnualChart(year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  const entriesQuery = useEntries(effectiveYear);
  const openingQuery = useOpeningBalance(effectiveYear);

  const items = React.useMemo((): MonthlyChartItem[] => {
    if (!entriesQuery.data || openingQuery.data == null) return [];
    return computeAnnualChart(entriesQuery.data, openingQuery.data, effectiveYear);
  }, [entriesQuery.data, openingQuery.data, effectiveYear]);

  return {
    items,
    isLoading: entriesQuery.isLoading || openingQuery.isLoading,
    isError: entriesQuery.isError || openingQuery.isError,
    error: entriesQuery.error ?? openingQuery.error,
    refetch: () => {
      void entriesQuery.refetch();
      void openingQuery.refetch();
    },
  };
}

/** `monthlySummaryProvider` for one month. */
export function useMonthlySummary(month: number, year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  const entriesQuery = useEntries(effectiveYear);
  const openingQuery = useOpeningBalance(effectiveYear);

  const summary = React.useMemo((): MonthlySummary | null => {
    if (!entriesQuery.data || openingQuery.data == null) return null;
    return computeMonthlySummary(entriesQuery.data, openingQuery.data, effectiveYear, month);
  }, [entriesQuery.data, openingQuery.data, effectiveYear, month]);

  return {
    summary,
    isLoading: entriesQuery.isLoading || openingQuery.isLoading,
    isError: entriesQuery.isError || openingQuery.isError,
    error: entriesQuery.error ?? openingQuery.error,
    refetch: () => {
      void entriesQuery.refetch();
      void openingQuery.refetch();
    },
  };
}

export function useCreateEntry() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: (input: EntryInput) => createEntry(input),
    onSuccess: () => {
      invalidateEntryData(client, year);
      toast({ title: 'Entry saved', variant: 'success' });
    },
    onError: (error) => toastError('Could not save entry', (error as Error).message),
  });
}

export function useUpdateEntry() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: EntryInput }) => updateEntry(id, input),
    onSuccess: () => {
      invalidateEntryData(client, year);
      toast({ title: 'Entry updated', variant: 'success' });
    },
    onError: (error) => toastError('Could not update entry', (error as Error).message),
  });
}

export function useDeleteEntry() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: (id: string) => deleteEntry(id),
    onSuccess: () => {
      invalidateEntryData(client, year);
      toast({ title: 'Entry deleted', variant: 'success' });
    },
    onError: (error) => toastError('Could not delete entry', (error as Error).message),
  });
}

/** **Feature A** — persist the year opening balance (`opening_balances`). */
export function useSaveOpeningBalance() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: (amount: number) => saveOpeningBalance({ year, amount }),
    onSuccess: () => {
      invalidateOpeningBalance(client, year);
      toast({ title: 'Opening balance saved', variant: 'success' });
    },
    onError: (error) => toastError('Could not save opening balance', (error as Error).message),
  });
}

