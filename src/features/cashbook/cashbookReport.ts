import { ENTRY_TYPE_LABELS } from '@/lib/constants';
import { formatDateDMY } from '@/lib/date';
import { formatMonthKey } from '@/lib/format';
import { round2 } from '@/lib/utils';
import { sumEntryTotals, type MonthTotals } from './monthlySummary';
import type { CashbookFilter, Entry } from '@/types';

/**
 * Cash-book report model backing the list page's PDF / Excel / CSV exports.
 *
 * The summary block is the `exportCashBookToExcel` block from the Flutter
 * `lib/export/export_utility.dart` (opening balance, new income, total income,
 * expenditure, balance), computed from the entries currently on screen — i.e.
 * after the cash-book filters (`applyCashbookFilter`). The monthly-totals block
 * is the same whole-year table the page renders at the bottom
 * (`monthlyTotalsProvider`), ordered oldest month first so the running
 * opening/closing chain reads top to bottom.
 */

export interface CashbookReportSummary {
  /** Manual year opening balance (`opening_balances`). */
  openingBalance: number;
  /** Σ `debit` amounts of the exported entries. */
  newIncome: number;
  /** `openingBalance + newIncome`. */
  totalIncome: number;
  /** Σ `credit` amounts of the exported entries. */
  expenditure: number;
  /** `totalIncome − expenditure`. */
  balance: number;
}

export interface CashbookReportRow {
  /** `'YYYY-MM-DD'` (Postgres `date`). */
  date: string;
  description: string;
  account: string;
  /** `'Receipt'` | `'Expense'`. */
  typeLabel: string;
  /** `debit` amount, `null` for expenses. */
  receipt: number | null;
  /** `credit` amount, `null` for receipts. */
  expense: number | null;
}

export interface CashbookReportMonth {
  /** `'YYYY-MM'`. */
  monthKey: string;
  /** `'January 2025'`. */
  label: string;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface CashbookReport {
  year: number;
  title: string;
  /** Human-readable description of the active filters. */
  subtitle: string;
  summary: CashbookReportSummary;
  entries: CashbookReportRow[];
  months: CashbookReportMonth[];
}

/** Reads back the store filter as report subtitle text, e.g. `All types · 2025`. */
export function describeCashbookFilter(filter: CashbookFilter, year: number): string {
  const parts: string[] = [];

  if (filter.type === 'all') {
    parts.push('All types');
  } else {
    parts.push(`${ENTRY_TYPE_LABELS[filter.type]}s only`);
  }

  if (filter.fromDate && filter.toDate) {
    parts.push(`${formatDateDMY(filter.fromDate)} – ${formatDateDMY(filter.toDate)}`);
  } else if (filter.fromDate) {
    parts.push(`From ${formatDateDMY(filter.fromDate)}`);
  } else if (filter.toDate) {
    parts.push(`Up to ${formatDateDMY(filter.toDate)}`);
  }

  const search = filter.search.trim();
  if (search) parts.push(`Search: "${search}"`);

  parts.push(String(year));
  return parts.join(' · ');
}

/** Build the report model for the current (filtered) cash-book list. */
export function buildCashbookReport({
  entries,
  year,
  openingBalance,
  monthlyTotals,
  filter,
}: {
  entries: readonly Entry[];
  year: number;
  openingBalance: number;
  monthlyTotals: Record<string, MonthTotals>;
  filter: CashbookFilter;
}): CashbookReport {
  const totals = sumEntryTotals(entries);
  const totalIncome = round2(openingBalance + totals.income);

  const months: CashbookReportMonth[] = Object.keys(monthlyTotals)
    .sort((a, b) => a.localeCompare(b))
    .map((key) => {
      const bucket = monthlyTotals[key];
      return {
        monthKey: key,
        label: formatMonthKey(key),
        openingBalance: bucket.openingBalance,
        receipts: bucket.receipts,
        expenses: bucket.expenses,
        closingBalance: bucket.balance,
      };
    });

  return {
    year,
    title: 'Cash book report',
    subtitle: describeCashbookFilter(filter, year),
    summary: {
      openingBalance: round2(openingBalance),
      newIncome: totals.income,
      totalIncome,
      expenditure: totals.expenses,
      balance: round2(totalIncome - totals.expenses),
    },
    entries: entries.map((entry) => ({
      date: entry.date,
      description: entry.description ?? '',
      account: entry.accounts?.name ?? '',
      typeLabel: ENTRY_TYPE_LABELS[entry.type],
      receipt: entry.type === 'debit' ? entry.amount : null,
      expense: entry.type === 'credit' ? entry.amount : null,
    })),
    months,
  };
}

/**
 * The report as CSV rows — summary block, entries with a TOTAL row, then the
 * monthly totals. Dates stay `'YYYY-MM-DD'` so the file round-trips through the
 * spreadsheet importer (project_docs.md §4.6).
 */
export function cashbookReportCsvRows(report: CashbookReport): (string | number)[][] {
  const rows: (string | number)[][] = [
    [report.title, report.subtitle],
    [],
    ['Opening balance', report.summary.openingBalance],
    ['New income (receipts)', report.summary.newIncome],
    ['Total income', report.summary.totalIncome],
    ['Expenditure', report.summary.expenditure],
    ['Balance', report.summary.balance],
    [],
    ['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense'],
    ...report.entries.map((row) => [
      row.date,
      row.description,
      row.account,
      row.typeLabel,
      row.receipt ?? '',
      row.expense ?? '',
    ]),
    ['TOTAL', '', '', '', report.summary.newIncome, report.summary.expenditure],
  ];

  if (report.months.length > 0) {
    rows.push(
      [],
      ['Monthly totals'],
      ['Month', 'Opening', 'Receipts', 'Expenses', 'Closing'],
      ...report.months.map((month) => [
        month.label,
        month.openingBalance,
        month.receipts,
        month.expenses,
        month.closingBalance,
      ]),
    );
  }

  return rows;
}
