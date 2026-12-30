import { overviewRows } from '@/features/ledger/ledgerReport';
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
export function exportSheets(sheets: SheetSpec[], filename: string, organisation = ''): void {
  const workbook = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const name = organisation.trim();
    const worksheet = XLSX.utils.aoa_to_sheet(name ? [[name], ...sheet.rows] : sheet.rows);
    if (name) {
      const last = XLSX.utils.decode_range(worksheet['!ref'] ?? 'A1').e.c;
      if (last) worksheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: last } }];
      worksheet['!cols'] = [{ wch: Math.max(24, Math.ceil(name.length / (last + 1))) }];
    }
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
  organisation = '',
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
  exportSheets([{ name: `Accounts ${year}`, rows }], `cashflow-accounts-${year}.xlsx`, organisation);
}

/** The cash book for a year, newest first. */
export function exportEntriesExcel(entries: readonly Entry[], year: number, organisation = ''): void {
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
  exportSheets([{ name: `Cash book ${year}`, rows }], `cashflow-cashbook-${year}.xlsx`, organisation);
}

/** Shared shape of the Ledger / A/C report (see `features/ledger/ledgerReport.ts`). */
export interface LedgerReportExcelInput {
  title: string;
  subtitle: string;
  from: string;
  to: string;
  scope: 'all' | string;
  yearOpening?: number;
  totals: {
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
  };
  accounts: readonly {
    accountId: string;
    account: string;
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
    transactions: readonly {
      date: string;
      description: string;
      account: string;
      typeLabel: string;
      receipt: number | null;
      expense: number | null;
      balance: number;
    }[];
  }[];
}

/** Excel-safe, unique worksheet name (max 31 chars, no `: \ / ? * [ ]`). */
function uniqueSheetName(raw: string, used: Set<string>): string {
  const base =
    raw.replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 31) || 'Account';
  let name = base;
  let suffix = 2;
  while (used.has(name)) {
    const tail = ` (${suffix})`;
    name = `${base.slice(0, 31 - tail.length)}${tail}`;
    suffix += 1;
  }
  used.add(name);
  return name;
}

/**
 * Ledger / A/C report — the `'all'` scope writes a Summary sheet (year totals +
 * accounts overview with Total) followed by one sheet per account; a single
 * account writes just its statement sheet. Each account sheet carries the
 * summary block, every transaction with its running balance and a TOTAL row.
 */
export function exportLedgerReportExcel(report: LedgerReportExcelInput, organisation = ''): void {
  const isAll = report.scope === 'all';
  const sheets: SheetSpec[] = [];
  const used = new Set<string>();

  if (isAll) {
    used.add('Summary');
    sheets.push({
      name: 'Summary',
      rows: [
        [report.title, report.subtitle],
        [],
        ['Opening balance', report.totals.openingBalance],
        ['Receipts', report.totals.receipts],
        ['Expenses', report.totals.expenses],
        ['Closing balance', report.totals.closingBalance],
        [],
        ['Account', 'Opening', 'Receipts', 'Expenses', 'Closing'],
        ...overviewRows(report).map((account) => [
          account.account,
          account.openingBalance,
          account.receipts,
          account.expenses,
          account.closingBalance,
        ]),
        [
          'Total',
          report.totals.openingBalance,
          report.totals.receipts,
          report.totals.expenses,
          report.totals.closingBalance,
        ],
      ],
    });
  }

  for (const account of report.accounts) {
    sheets.push({
      name: uniqueSheetName(account.account, used),
      rows: [
        ['Ledger statement', `${account.account} · ${report.from} – ${report.to}`],
        [],
        ['Opening balance', account.openingBalance],
        ['Receipts', account.receipts],
        ['Expenses', account.expenses],
        ['Closing balance', account.closingBalance],
        [],
        ['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense', 'Balance'],
        ...account.transactions.map((tx) => [
          tx.date,
          tx.description,
          tx.account,
          tx.typeLabel,
          tx.receipt ?? '',
          tx.expense ?? '',
          tx.balance,
        ]),
        ['TOTAL', '', '', '', account.receipts, account.expenses, account.closingBalance],
      ],
    });
  }

  const rawSlug = isAll ? 'all' : (report.accounts[0]?.account ?? report.scope);
  const slug = rawSlug.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'account';
  exportSheets(sheets, `cashflow-ledger-report-${slug}-${timestampSuffix()}.xlsx`, organisation);
}

/** Shared shape of the Ledger / A/C summary report (see `features/ledger/ledgerReport.ts`). */
export interface LedgerSummaryExcelInput {
  title: string;
  subtitle: string;
  from: string;
  to: string;
  scope: 'all' | string;
  yearOpening?: number;
  totals: {
    transactions: number;
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
  };
  accounts: readonly {
    accountId: string;
    account: string;
    transactions: number;
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
  }[];
}

/**
 * Ledger / A/C summary report — one `Summary` sheet with a row per account
 * (transactions count, opening, receipts, expenses, closing) and a Total row.
 */
export function exportLedgerSummaryExcel(report: LedgerSummaryExcelInput, organisation = ''): void {
  const rows: Cell[][] = [
    [report.title, report.subtitle],
    [],
    ['Account', 'Transactions', 'Opening', 'Receipts', 'Expenses', 'Closing'],
    ...overviewRows(report).map((account) => [
      account.account,
      account.transactions,
      account.openingBalance,
      account.receipts,
      account.expenses,
      account.closingBalance,
    ]),
    [
      'Total',
      report.totals.transactions,
      report.totals.openingBalance,
      report.totals.receipts,
      report.totals.expenses,
      report.totals.closingBalance,
    ],
  ];

  const rawSlug = report.scope === 'all' ? 'all' : (report.accounts[0]?.account ?? report.scope);
  const slug = rawSlug.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'account';
  exportSheets(
    [{ name: 'Summary', rows }],
    `cashflow-ledger-summary-${slug}-${timestampSuffix()}.xlsx`,
    organisation,
  );
}

/** Shared shape of the monthly report (see `features/cashbook/monthly/monthlyReport.ts`). */
export interface MonthlyReportExcelInput {
  year: number;
  scope: 'all' | number;
  title: string;
  subtitle: string;
  totals: {
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
  };
  months: readonly {
    monthKey: string;
    month: number;
    shortLabel: string;
    label: string;
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
    transactions: readonly {
      date: string;
      description: string;
      account: string;
      typeLabel: string;
      receipt: number | null;
      expense: number | null;
    }[];
    receiptsByAccount: readonly { accountId: string; account: string; amount: number }[];
    expensesByAccount: readonly { accountId: string; account: string; amount: number }[];
  }[];
}

/**
 * `monthly_export_excell.dart` — the monthly cash book report. A single-month
 * scope writes one statement sheet; the `'all'` scope writes a Summary sheet
 * (year totals + 12-month overview) followed by one tab per month that had
 * activity. Each month sheet holds the statement summary, every transaction of
 * the month (with a TOTAL row) and the receipts/expenses-by-account roll-ups.
 */
export function exportMonthlyReportExcel(report: MonthlyReportExcelInput, organisation = ''): void {
  const isYear = report.months.length > 1;
  const sheets: SheetSpec[] = [];

  if (isYear) {
    sheets.push({
      name: 'Summary',
      rows: [
        [report.title, report.subtitle],
        [],
        ['Opening balance', report.totals.openingBalance],
        ['Receipts', report.totals.receipts],
        ['Expenses', report.totals.expenses],
        ['Closing balance', report.totals.closingBalance],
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
      ],
    });
  }

  const detail = isYear
    ? report.months.filter(
        (month) => month.receiptsByAccount.length > 0 || month.expensesByAccount.length > 0,
      )
    : report.months;

  for (const month of detail) {
    sheets.push({
      // Excel caps sheet names at 31 chars.
      name: `${month.shortLabel} ${report.year}`.slice(0, 31),
      rows: [
        ['Monthly statement', month.label],
        [],
        ['Opening balance', month.openingBalance],
        ['Receipts', month.receipts],
        ['Expenses', month.expenses],
        ['Closing balance', month.closingBalance],
        [],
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
      ],
    });
  }

  const slug = report.scope === 'all' ? 'all' : String(report.scope).padStart(2, '0');
  exportSheets(sheets, `cashflow-monthly-report-${report.year}-${slug}-${timestampSuffix()}.xlsx`, organisation);
}

/** Shared shape of the cash-book report (see `features/cashbook/cashbookReport.ts`). */
export interface CashbookReportExcelInput {
  year: number;
  title: string;
  subtitle: string;
  summary: {
    openingBalance: number;
    newIncome: number;
    totalIncome: number;
    expenditure: number;
    balance: number;
  };
  entries: readonly {
    date: string;
    description: string;
    account: string;
    typeLabel: string;
    receipt: number | null;
    expense: number | null;
  }[];
  months: readonly {
    label: string;
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
  }[];
}

/**
 * Cash-book report (`export_utility.dart` → `exportCashBookToExcel`) — a summary
 * sheet (opening balance / new income / total income / expenditure / balance +
 * monthly totals) and an entries sheet with receipt/expense columns and a TOTAL
 * row. Dates stay `'YYYY-MM-DD'` so the entries sheet can be re-imported.
 */
export function exportCashbookReportExcel(report: CashbookReportExcelInput, organisation = ''): void {
  const summaryRows: Cell[][] = [
    [report.title, report.subtitle],
    [],
    ['Opening balance', report.summary.openingBalance],
    ['New income (receipts)', report.summary.newIncome],
    ['Total income', report.summary.totalIncome],
    ['Expenditure', report.summary.expenditure],
    ['Balance', report.summary.balance],
  ];

  if (report.months.length > 0) {
    summaryRows.push(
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

  const entryRows: Cell[][] = [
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

  exportSheets(
    [
      { name: 'Summary', rows: summaryRows },
      { name: `Entries ${report.year}`, rows: entryRows },
    ],
    `cashflow-cashbook-report-${report.year}-${timestampSuffix()}.xlsx`,
    organisation,
  );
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
  organisation = '',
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
    organisation,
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
