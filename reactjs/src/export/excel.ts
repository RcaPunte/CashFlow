import * as XLSX from 'xlsx';
import { downloadBlob, timestampSuffix } from '@/lib/download';
import { toDateOnly } from '@/lib/date';
import type { Account, AccountTotals, Budget, BudgetItem, Entry } from '@/types';

/**
 * Excel export/import via SheetJS — replaces `syncfusion_flutter_xlsio`
 * (`account_export.dart`, `budget_excel_export.dart`, `monthly_export_excell.dart`,
 * `cashbook_template_exporter.dart`).
 */

type Cell = string | number | null | undefined;

export interface SheetSpec {
  name: string;
  rows: Cell[][];
}

/** Build an `.xlsx` workbook from one or more sheets and download it. */
export function exportSheets(sheets: SheetSpec[], filename: string): void {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const worksheet = XLSX.utils.aoa_to_sheet(sheet.rows);
    // Sheet names are capped at 31 chars by the format.
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  downloadBlob(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
    filename,
  );
}

/** `account_export.dart` — accounts with their in/out totals. */
export function exportAccountsExcel(
  accounts: readonly Account[],
  totals: Record<string, AccountTotals>,
  year: number,
): void {
  const rows: Cell[][] = [
    ['Account', 'Type', 'Parent', 'Limit', 'Limit period', 'Money in', 'Money out', 'Balance'],
  ];
  const byId = new Map(accounts.map((a) => [a.id, a]));
  for (const account of accounts) {
    const total = totals[account.id] ?? { in: 0, out: 0 };
    rows.push([
      account.name,
      account.account_type,
      account.parent_account_id ? (byId.get(account.parent_account_id)?.name ?? '') : '',
      account.limit_amount ?? '',
      account.limit_period ?? '',
      total.in,
      total.out,
      total.in - total.out,
    ]);
  }
  exportSheets([{ name: `Accounts ${year}`, rows }], `cashflow-accounts-${year}.xlsx`);
}

/** The cash book for a year, newest first. */
export function exportEntriesExcel(entries: readonly Entry[], year: number): void {
  const rows: Cell[][] = [
    ['Date', 'Description', 'Account', 'Type', 'Amount', 'Signed amount'],
  ];
  for (const entry of entries) {
    rows.push([
      entry.date,
      entry.description ?? '',
      entry.accounts?.name ?? '',
      entry.type === 'debit' ? 'Receipt' : 'Expense',
      entry.amount,
      entry.type === 'debit' ? entry.amount : -entry.amount,
    ]);
  }
  exportSheets([{ name: `Cash book ${year}`, rows }], `cashflow-cashbook-${year}.xlsx`);
}

/**
 * `budget_excel_export.dart` — budget header plus one row per budget item with
 * budgeted / previous actual / actual / variance / utilisation columns.
 */
export function exportBudgetExcel(
  budget: Budget,
  items: readonly BudgetItem[],
  summary: {
    totalBudgeted: number;
    totalPrevious: number;
    totalActualExpense: number;
    variance: number;
    utilizationPercent: number;
  },
): void {
  const header: Cell[][] = [
    ['Budget', budget.name],
    ['Year', `${budget.year} (${budget.year_type})`],
    ['Type', budget.type],
    ['Status', budget.status],
    ['Account', budget.account_name ?? budget.accounts?.name ?? 'Org-wide'],
    ['Opening balance', budget.opening_balance ?? 0],
    [],
    ['Total budgeted', summary.totalBudgeted],
    ['Total previous actual', summary.totalPrevious],
    ['Total actual expense', summary.totalActualExpense],
    ['Variance (actual − budgeted)', summary.variance],
    ['Utilisation %', summary.utilizationPercent],
    [],
  ];

  const rows: Cell[][] = [
    ['Account', 'Budgeted', 'Previous actual', 'Actual income', 'Actual expense', 'Variance', 'Utilisation %'],
  ];
  for (const item of items) {
    const actualExpense = item.actual_expense ?? 0;
    const variance = actualExpense - item.budgeted_amount;
    rows.push([
      item.account_name ?? item.account_id,
      item.budgeted_amount,
      item.previous_actual,
      item.actual_income ?? 0,
      actualExpense,
      variance,
      item.budgeted_amount > 0 ? (actualExpense / item.budgeted_amount) * 100 : 0,
    ]);
  }

  exportSheets(
    [{ name: 'Budget summary', rows: header }, { name: 'Budget items', rows }],
    `cashflow-budget-${budget.name.replace(/[^\w-]+/g, '-').toLowerCase()}-${timestampSuffix()}.xlsx`,
  );
}

/**
 * `cashbook_template_exporter.dart` — the empty template the importer expects
 * (`date, description, account, receipt, expense`).
 */
export function exportCashbookTemplate(): void {
  const rows: Cell[][] = [
    ['date', 'description', 'account', 'receipt', 'expense'],
    [toDateOnly(new Date()), 'Opening cash', 'Cash', 5000, ''],
    [toDateOnly(new Date()), 'Stationery', 'Cash', '', 250],
  ];
  exportSheets([{ name: 'Cashbook', rows }], 'cashflow-import-template.xlsx');
}

export { XLSX };
