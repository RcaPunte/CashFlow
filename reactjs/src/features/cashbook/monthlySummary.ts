import { MONTH_LABELS, monthKey } from '@/lib/date';
import { round2 } from '@/lib/utils';
import type { Entry } from '@/types';

/**
 * Derivation of `monthly_summary_provider.dart` (§5.2) and
 * `cash_book_group_provider.dart` (`monthlyTotalsProvider`).
 *
 * The Flutter version issues three queries per month (year opening, prior entries,
 * month entries) and `annualChartProvider` loops months 1..12 — 36 round trips per
 * dashboard render. Because the year's entries are already loaded for the cash
 * book, these pure functions reproduce the identical arithmetic client-side from
 * one dataset (project_docs.md §5.2, §10 #4).
 */

export interface MonthlySummary {
  monthKey: string;
  month: number;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
  receiptsByAccount: Record<string, number>;
  expensesByAccount: Record<string, number>;
}

export interface MonthlyChartItem {
  month: number;
  monthKey: string;
  monthLabel: string;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface MonthTotals {
  receipts: number;
  expenses: number;
  openingBalance: number;
  balance: number;
}

/** Entries keyed by `'YYYY-MM'` (groupedEntriesProvider). */
export function groupEntriesByMonth(entries: readonly Entry[]): Map<string, Entry[]> {
  const map = new Map<string, Entry[]>();
  for (const entry of entries) {
    const key = entry.date.slice(0, 7); // 'YYYY-MM'
    const bucket = map.get(key);
    if (bucket) bucket.push(entry);
    else map.set(key, [entry]);
  }
  return map;
}

/** Sorted `'YYYY-MM'` keys, newest first. */
export function sortedMonthKeysDesc(groups: Map<string, Entry[]>): string[] {
  return Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));
}

/**
 * `monthlyTotalsProvider` — running monthly receipts/expenses/opening/balance,
 * seeded from the year opening balance. Months without entries are absent (the
 * Flutter provider does not zero-fill), so callers iterate the returned keys.
 */
export function computeMonthlyTotals(
  entries: readonly Entry[],
  yearOpeningBalance: number,
): Record<string, MonthTotals> {
  const groups = groupEntriesByMonth(entries);
  const totals: Record<string, MonthTotals> = {};

  groups.forEach((list, key) => {
    let receipts = 0;
    let expenses = 0;
    for (const entry of list) {
      if (entry.type === 'debit') receipts += entry.amount;
      else expenses += entry.amount;
    }
    totals[key] = { receipts, expenses, openingBalance: 0, balance: 0 };
  });

  const ascending = Object.keys(totals).sort((a, b) => a.localeCompare(b));
  let previousClosing = yearOpeningBalance;

  for (const key of ascending) {
    const month = Number(key.split('-')[1]);
    const bucket = totals[key];
    bucket.openingBalance = month === 1 ? yearOpeningBalance : previousClosing;
    bucket.balance = bucket.openingBalance + bucket.receipts - bucket.expenses;
    previousClosing = bucket.balance;
  }

  return totals;
}

/**
 * `monthlySummaryProvider` for a single month.
 *
 * `openingBalance = yearOpening + Σ(entries in [Jan 1, monthStart))` where a
 * `debit` adds and a `credit` subtracts; then receipts/expenses for the month.
 */
export function computeMonthlySummary(
  entries: readonly Entry[],
  yearOpeningBalance: number,
  year: number,
  month: number,
): MonthlySummary {
  const monthStr = String(month).padStart(2, '0');
  const monthPrefix = `${year}-${monthStr}`;

  let priorNet = 0;
  let receipts = 0;
  let expenses = 0;
  const receiptsByAccount: Record<string, number> = {};
  const expensesByAccount: Record<string, number> = {};

  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    if (key < monthPrefix) {
      priorNet += entry.type === 'debit' ? entry.amount : -entry.amount;
      continue;
    }
    if (key !== monthPrefix) continue;

    if (entry.type === 'debit') {
      receipts += entry.amount;
      receiptsByAccount[entry.account_id] =
        (receiptsByAccount[entry.account_id] ?? 0) + entry.amount;
    } else {
      expenses += entry.amount;
      expensesByAccount[entry.account_id] =
        (expensesByAccount[entry.account_id] ?? 0) + entry.amount;
    }
  }

  const openingBalance = yearOpeningBalance + priorNet;
  return {
    monthKey: monthPrefix,
    month,
    openingBalance: round2(openingBalance),
    receipts: round2(receipts),
    expenses: round2(expenses),
    closingBalance: round2(openingBalance + receipts - expenses),
    receiptsByAccount,
    expensesByAccount,
  };
}

/**
 * `annualChartProvider` — the 12 monthly chart items for a year
 * (`MonthlyChartItem { openingBalance, monthLabel, receipts, expenses, closingBalance }`).
 */
export function computeAnnualChart(
  entries: readonly Entry[],
  yearOpeningBalance: number,
  year: number,
): MonthlyChartItem[] {
  let priorNet = 0;
  const items: MonthlyChartItem[] = [];

  for (let month = 1; month <= 12; month += 1) {
    const summary = computeMonthlySummary(entries, 0, year, month);
    const openingBalance = round2(yearOpeningBalance + priorNet);
    const closingBalance = round2(openingBalance + summary.receipts - summary.expenses);

    items.push({
      month,
      monthKey: `${year}-${String(month).padStart(2, '0')}`,
      monthLabel: MONTH_LABELS[month - 1],
      openingBalance,
      receipts: summary.receipts,
      expenses: summary.expenses,
      closingBalance,
    });

    priorNet += summary.receipts - summary.expenses;
  }

  return items;
}

/**
 * Dashboard KPIs — an exact port of `_DashboardSummaryCards`
 * (`cash_book_dashboard.dart:363-440`):
 *
 *   openingBalance = the first month's opening balance (i.e. the year opening)
 *   newReceipts    = Σ receipts over the 12 months
 *   totalExpenses  = Σ expenses over the 12 months
 *   totalIncome    = openingBalance + newReceipts
 *   netBalance     = totalIncome − totalExpenses
 */
export function chartTotals(items: readonly MonthlyChartItem[]) {
  let openingBalance = 0;
  let newReceipts = 0;
  let totalExpenses = 0;

  if (items.length > 0) openingBalance = items[0].openingBalance;
  for (const item of items) {
    newReceipts += item.receipts;
    totalExpenses += item.expenses;
  }

  const totalIncome = openingBalance + newReceipts;
  return {
    openingBalance: round2(openingBalance),
    newReceipts: round2(newReceipts),
    totalExpenses: round2(totalExpenses),
    totalIncome: round2(totalIncome),
    netBalance: round2(totalIncome - totalExpenses),
  };
}

/** Grand totals for a (possibly filtered) list of entries. */
export interface EntryTotals {
  /** Σ `debit` amounts — money in. */
  income: number;
  /** Σ `credit` amounts — money out. */
  expenses: number;
  /** `income − expenses`. */
  net: number;
}

/**
 * Totals for the entries currently on screen (after the cash book filters).
 * Unlike `computeMonthlyTotals` this is a plain sum — no opening balance chain.
 */
export function sumEntryTotals(entries: readonly Entry[]): EntryTotals {
  let income = 0;
  let expenses = 0;
  for (const entry of entries) {
    if (entry.type === 'debit') income += entry.amount;
    else expenses += entry.amount;
  }
  return {
    income: round2(income),
    expenses: round2(expenses),
    net: round2(income - expenses),
  };
}

/** `'YYYY-MM'` for a `Date`. */
export const keyForDate = (date: Date) => monthKey(date);

/** `'YYYY-MM'` → `{ year, month }`. */
export function parseMonthKey(key: string): { year: number; month: number } {
  const [yearStr, monthStr] = key.split('-');
  return { year: Number(yearStr), month: Number(monthStr) };
}

