import { ENTRY_TYPE_LABELS } from '@/lib/constants';
import { MONTH_LABELS } from '@/lib/date';
import { formatMonthYear } from '@/lib/format';
import { round2, sum } from '@/lib/utils';
import { computeMonthlySummary } from '../monthlySummary';
import type { Entry } from '@/types';

/**
 * Monthly cash book report model backing the PDF / Excel / CSV exports on the
 * Reports pages (`MonthlyReportListPage` and `MonthlyReportPage`).
 *
 * `scope: 'all'` produces the whole year — January to December, with the same
 * chained opening/closing balances as `computeAnnualChart` (months without
 * entries carry the previous closing balance and show zero receipts/expenses) —
 * while a numeric scope produces that single month. Arithmetic is delegated to
 * `computeMonthlySummary` (§5.2) so the export always matches the screens.
 *
 * Every month carries both the **full transaction list** (each entry, oldest
 * first) and the receipts/expenses-by-account roll-up, so the exports are a
 * complete statement rather than an account summary only.
 */

export type MonthlyReportScope = 'all' | number;

export interface MonthlyReportAccountRow {
  accountId: string;
  account: string;
  amount: number;
}

/** One entry of the month, as listed in the statement / exports. */
export interface MonthlyReportTransaction {
  id: string;
  /** `'YYYY-MM-DD'`. */
  date: string;
  description: string;
  account: string;
  type: Entry['type'];
  /** `'Receipt'` | `'Expense'`. */
  typeLabel: string;
  amount: number;
  /** `debit` amount, `null` for expenses. */
  receipt: number | null;
  /** `credit` amount, `null` for receipts. */
  expense: number | null;
}

export interface MonthlyReportMonth {
  /** `'YYYY-MM'`. */
  monthKey: string;
  month: number;
  /** `'Jan'` — used for Excel tab names / filenames. */
  shortLabel: string;
  /** `'January 2025'`. */
  label: string;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
  /** Every entry of the month, oldest first. */
  transactions: MonthlyReportTransaction[];
  /** Largest amount first. */
  receiptsByAccount: MonthlyReportAccountRow[];
  expensesByAccount: MonthlyReportAccountRow[];
}

export interface MonthlyReportTotals {
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface MonthlyReport {
  year: number;
  scope: MonthlyReportScope;
  title: string;
  subtitle: string;
  /** Year totals for `'all'`, the month's own figures for a single month. */
  totals: MonthlyReportTotals;
  /** 1 entry for a single month, 12 entries (Jan → Dec) for `'all'`. */
  months: MonthlyReportMonth[];
}

/** `'all'` or a 1-based month → filename slug (`'all'` | `'03'`). */
export function monthlyReportSlug(scope: MonthlyReportScope): string {
  return scope === 'all' ? 'all' : String(scope).padStart(2, '0');
}

function toAccountRows(
  byAccount: Record<string, number>,
  resolveName: (accountId: string) => string,
): MonthlyReportAccountRow[] {
  return Object.entries(byAccount)
    .map(([accountId, amount]) => ({ accountId, account: resolveName(accountId), amount }))
    .sort((a, b) => b.amount - a.amount || a.account.localeCompare(b.account));
}

/** Build the report for a single month or for every month of the year. */
export function buildMonthlyReport({
  entries,
  yearOpeningBalance,
  year,
  scope,
  accountNames = {},
}: {
  entries: readonly Entry[];
  /** Manual year opening balance (`opening_balances`). */
  yearOpeningBalance: number;
  year: number;
  scope: MonthlyReportScope;
  /** `accounts.id → name`; falls back to the joined `accounts.name` on entries. */
  accountNames?: Record<string, string>;
}): MonthlyReport {
  const namesFromEntries = new Map<string, string>();
  for (const entry of entries) {
    const name = entry.accounts?.name;
    if (name && !namesFromEntries.has(entry.account_id)) namesFromEntries.set(entry.account_id, name);
  }
  const resolveName = (accountId: string) =>
    accountNames[accountId] ?? namesFromEntries.get(accountId) ?? accountId;

  // Every entry, bucketed by `'YYYY-MM'` and listed oldest first.
  const transactionsByMonth = new Map<string, MonthlyReportTransaction[]>();
  for (const entry of entries) {
    const key = entry.date.slice(0, 7);
    const transaction: MonthlyReportTransaction = {
      id: entry.id,
      date: entry.date,
      description: entry.description ?? '',
      account: resolveName(entry.account_id),
      type: entry.type,
      typeLabel: ENTRY_TYPE_LABELS[entry.type],
      amount: entry.amount,
      receipt: entry.type === 'debit' ? entry.amount : null,
      expense: entry.type === 'credit' ? entry.amount : null,
    };
    const bucket = transactionsByMonth.get(key);
    if (bucket) bucket.push(transaction);
    else transactionsByMonth.set(key, [transaction]);
  }
  for (const bucket of transactionsByMonth.values()) {
    bucket.sort((a, b) => a.date.localeCompare(b.date));
  }

  const monthNumbers =
    scope === 'all' ? Array.from({ length: 12 }, (_, index) => index + 1) : [scope];

  const months: MonthlyReportMonth[] = monthNumbers.map((month) => {
    const summary = computeMonthlySummary(entries, yearOpeningBalance, year, month);
    return {
      monthKey: summary.monthKey,
      month,
      shortLabel: MONTH_LABELS[month - 1],
      label: formatMonthYear(year, month),
      openingBalance: summary.openingBalance,
      receipts: summary.receipts,
      expenses: summary.expenses,
      closingBalance: summary.closingBalance,
      transactions: transactionsByMonth.get(summary.monthKey) ?? [],
      receiptsByAccount: toAccountRows(summary.receiptsByAccount, resolveName),
      expensesByAccount: toAccountRows(summary.expensesByAccount, resolveName),
    };
  });

  const totals: MonthlyReportTotals =
    scope === 'all'
      ? {
          openingBalance: months[0].openingBalance,
          receipts: round2(sum(months.map((month) => month.receipts))),
          expenses: round2(sum(months.map((month) => month.expenses))),
          closingBalance: months[months.length - 1].closingBalance,
        }
      : {
          openingBalance: months[0].openingBalance,
          receipts: months[0].receipts,
          expenses: months[0].expenses,
          closingBalance: months[0].closingBalance,
        };

  return {
    year,
    scope,
    title: 'Monthly cash book report',
    subtitle: scope === 'all' ? `All months (Jan – Dec ${year})` : formatMonthYear(year, scope),
    totals,
    months,
  };
}

/**
 * Months that get a detail block in the exports: always the single month when
 * the scope is one month, otherwise only the months that actually moved money.
 */
export function reportDetailMonths(report: MonthlyReport): MonthlyReportMonth[] {
  if (report.months.length === 1) return report.months;
  return report.months.filter(
    (month) =>
      month.transactions.length > 0 ||
      month.receiptsByAccount.length > 0 ||
      month.expensesByAccount.length > 0,
  );
}

/**
 * The report as CSV rows — summary block, a month overview + TOTAL when the
 * scope is `'all'`, then per detail month: every transaction (with a TOTAL row)
 * followed by the receipts/expenses-by-account roll-ups.
 */
export function monthlyReportCsvRows(report: MonthlyReport): (string | number)[][] {
  const rows: (string | number)[][] = [
    [report.title, report.subtitle],
    [],
    ['Opening balance', report.totals.openingBalance],
    ['Receipts', report.totals.receipts],
    ['Expenses', report.totals.expenses],
    ['Closing balance', report.totals.closingBalance],
  ];

  const isYear = report.months.length > 1;
  if (isYear) {
    rows.push(
      [],
      ['Month', 'Opening', 'Receipts', 'Expenses', 'Closing'],
      ...report.months.map((month) => [
        month.label,
        month.openingBalance,
        month.receipts,
        month.expenses,
        month.closingBalance,
      ]),
      [
        'Total',
        report.totals.openingBalance,
        report.totals.receipts,
        report.totals.expenses,
        report.totals.closingBalance,
      ],
    );
  }

  for (const month of reportDetailMonths(report)) {
    if (isYear) rows.push([], [month.label]);
    rows.push(
      ['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense'],
      ...month.transactions.map((tx) => [
        tx.date,
        tx.description,
        tx.account,
        tx.typeLabel,
        tx.receipt ?? '',
        tx.expense ?? '',
      ]),
      ['TOTAL', '', '', '', month.receipts, month.expenses],
      [],
      ['Receipts by account', 'Amount'],
      ...month.receiptsByAccount.map((row) => [row.account, row.amount]),
      [],
      ['Expenses by account', 'Amount'],
      ...month.expensesByAccount.map((row) => [row.account, row.amount]),
    );
  }

  return rows;
}
