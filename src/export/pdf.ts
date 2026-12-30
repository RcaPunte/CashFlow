import { overviewRows } from '@/features/ledger/ledgerReport';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { downloadBlob, fetchAsBase64, timestampSuffix } from '@/lib/download';
import { formatCurrency } from '@/lib/format';
import { formatDateDMY } from '@/lib/date';
import type { Budget, BudgetItem, LedgerEntry } from '@/types';

/**
 * PDF export via jsPDF + jspdf-autotable — replaces the Flutter `pdf` package
 * exports (`budget_pdf_export.dart`, `ledger_pdf_export.dart`,
 * `monthly_pdf_export.dart`).
 *
 * Currency is rendered with the **₹** glyph, which the built-in Helvetica cannot
 * encode, so we register Roboto from `/public/fonts/Roboto.ttf` — the same font
 * asset the Flutter app loaded for its PDFs. If it can't be loaded (offline build,
 * missing asset) we fall back to ASCII-safe output.
 */
let fontCache: string | null | undefined;

async function getFontBase64(): Promise<string | null> {
  if (fontCache === undefined) {
    fontCache = await fetchAsBase64(`${import.meta.env.BASE_URL}fonts/Roboto.ttf`);
  }
  return fontCache;
}

export async function createPdf(): Promise<{ doc: jsPDF; unicodeFont: boolean }> {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const base64 = await getFontBase64();
  if (base64) {
    try {
      doc.addFileToVFS('Roboto.ttf', base64);
      doc.addFont('Roboto.ttf', 'Roboto', 'normal');
      doc.setFont('Roboto');
      return { doc, unicodeFont: true };
    } catch {
      // Fall through to Helvetica.
    }
  }
  return { doc, unicodeFont: false };
}

/** ASCII fallback when the Unicode font is unavailable. */
function money(value: number, unicodeFont: boolean): string {
  const formatted = formatCurrency(value);
  return unicodeFont ? formatted : formatted.replace('₹', 'Rs. ');
}

function finalY(doc: jsPDF): number {
  const withTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return withTable.lastAutoTable?.finalY ?? 0;
}

function saveReport(doc: jsPDF, organisation: string, filename: string) {
  const name = organisation.trim();
  if (name) {
    doc.setFont(doc.getFontList().Roboto ? 'Roboto' : 'helvetica', 'normal');
    doc.setFontSize(11).setTextColor('#006D66');
    const available = doc.internal.pageSize.getWidth() - 80;
    const size = 11 * Math.min(1, available / Math.max(1, doc.getTextWidth(name)));
    for (let page = 1; page <= doc.getNumberOfPages(); page++) {
      doc.setPage(page);
      doc.setFontSize(size).text(name, 40, 23);
    }
  }
  doc.save(filename);
}

function header(doc: jsPDF, title: string, subtitle: string): number {
  doc.setFontSize(16);
  doc.text(title, 40, 44);
  doc.setFontSize(10);
  doc.setTextColor(110);
  doc.text(subtitle, 40, 62);
  doc.setTextColor(0);
  return 80;
}

const PDF_OPTIONS = (unicodeFont: boolean) => ({
  styles: { font: unicodeFont ? 'Roboto' : 'helvetica', fontSize: 9 },
});

/** `ledger_pdf_export.dart` — a ledger statement with an opening balance + running total. */
export async function exportLedgerPdf({
  title,
  subtitle,
  openingBalance,
  entries,
}: {
  title: string;
  subtitle: string;
  openingBalance: number;
  entries: readonly LedgerEntry[];
}, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  let y = header(doc, title, subtitle);

  doc.setFontSize(10);
  doc.text(`Opening balance: ${money(openingBalance, unicodeFont)}`, 40, y);
  y += 16;

  let running = openingBalance;
  const body = entries.map((entry) => {
    running += entry.type === 'debit' ? entry.amount : -entry.amount;
    return [
      formatDateDMY(entry.date),
      entry.accounts?.name ?? '',
      entry.description ?? '',
      entry.type === 'debit' ? money(entry.amount, unicodeFont) : '',
      entry.type === 'credit' ? money(entry.amount, unicodeFont) : '',
      money(running, unicodeFont),
    ];
  });

  autoTable(doc, {
    startY: y,
    head: [['Date', 'Account', 'Description', 'Receipt', 'Expense', 'Balance']],
    body,
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: {
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  saveReport(doc, organisation, `cashflow-ledger-${timestampSuffix()}.pdf`);
}

/** Shared shape of the Ledger / A/C report (see `features/ledger/ledgerReport.ts`). */
export interface LedgerReportPdfInput {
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

/**
 * Ledger / A/C report — summary lines, an accounts overview table with a totals
 * footer when the scope is `'all'`, then one statement per account: every
 * transaction with its running balance and a footer carrying the receipts,
 * expenses and closing balance.
 */
export async function exportLedgerReportPdf(report: LedgerReportPdfInput, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, report.title, report.subtitle);

  doc.setFontSize(10);
  const lines = [
    `Opening balance: ${money(report.totals.openingBalance, unicodeFont)}`,
    `Receipts: ${money(report.totals.receipts, unicodeFont)}`,
    `Expenses: ${money(report.totals.expenses, unicodeFont)}`,
    `Closing balance: ${money(report.totals.closingBalance, unicodeFont)}`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, y + index * 14));

  const isAll = report.scope === 'all';
  let cursor = y + lines.length * 14 + 10;

  if (isAll) {
    autoTable(doc, {
      startY: cursor,
      head: [['Account', 'Opening', 'Receipts', 'Expenses', 'Closing']],
      body: overviewRows(report).map((account) => [
        account.account,
        money(account.openingBalance, unicodeFont),
        money(account.receipts, unicodeFont),
        money(account.expenses, unicodeFont),
        money(account.closingBalance, unicodeFont),
      ]),
      foot: [
        [
          'Total',
          money(report.totals.openingBalance, unicodeFont),
          money(report.totals.receipts, unicodeFont),
          money(report.totals.expenses, unicodeFont),
          money(report.totals.closingBalance, unicodeFont),
        ],
      ],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [37, 99, 235] },
      footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });
    cursor = finalY(doc) + 18;
  }

  const pageHeight = doc.internal.pageSize.getHeight();

  for (const account of report.accounts) {
    if (isAll) {
      // Keep the account heading together with its statement.
      if (cursor > pageHeight - 140) {
        doc.addPage();
        cursor = 60;
      }
      doc.setFontSize(12);
      doc.text(account.account, 40, cursor);
      cursor += 10;
    }

    const body = account.transactions.map((tx) => [
      formatDateDMY(tx.date),
      tx.description,
      tx.account,
      tx.typeLabel,
      tx.receipt === null ? '' : money(tx.receipt, unicodeFont),
      tx.expense === null ? '' : money(tx.expense, unicodeFont),
      money(tx.balance, unicodeFont),
    ]);

    autoTable(doc, {
      startY: cursor,
      head: [['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense', 'Balance']],
      body: body.length
        ? body
        : [['No transactions', '', '', '', '', '', money(account.closingBalance, unicodeFont)]],
      foot: [
        [
          'Total',
          '',
          '',
          '',
          money(account.receipts, unicodeFont),
          money(account.expenses, unicodeFont),
          money(account.closingBalance, unicodeFont),
        ],
      ],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [37, 99, 235] },
      footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
        6: { halign: 'right' },
      },
    });

    cursor = finalY(doc) + 18;
  }

  const rawSlug = report.scope === 'all' ? 'all' : (report.accounts[0]?.account ?? report.scope);
  const slug =
    rawSlug.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'account';
  saveReport(doc, organisation, `cashflow-ledger-report-${slug}-${timestampSuffix()}.pdf`);
}

/** Shared shape of the Ledger / A/C summary report (see `features/ledger/ledgerReport.ts`). */
export interface LedgerSummaryPdfInput {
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
 * Ledger / A/C summary report — a single table with one row per account
 * (transactions count, opening, receipts, expenses, closing) and a Total footer.
 */
export async function exportLedgerSummaryPdf(report: LedgerSummaryPdfInput, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, report.title, report.subtitle);

  autoTable(doc, {
    startY: y,
    head: [['Account', 'Transactions', 'Opening', 'Receipts', 'Expenses', 'Closing']],
    body: overviewRows(report).map((account) => [
      account.account,
      String(account.transactions),
      money(account.openingBalance, unicodeFont),
      money(account.receipts, unicodeFont),
      money(account.expenses, unicodeFont),
      money(account.closingBalance, unicodeFont),
    ]),
    foot: [
      [
        'Total',
        String(report.totals.transactions),
        money(report.totals.openingBalance, unicodeFont),
        money(report.totals.receipts, unicodeFont),
        money(report.totals.expenses, unicodeFont),
        money(report.totals.closingBalance, unicodeFont),
      ],
    ],
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
    footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  const rawSlug = report.scope === 'all' ? 'all' : (report.accounts[0]?.account ?? report.scope);
  const slug =
    rawSlug.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'account';
  saveReport(doc, organisation, `cashflow-ledger-summary-${slug}-${timestampSuffix()}.pdf`);
}

/**
 * `budget_pdf_export.dart` — budget header, totals and the per-item variance table.
 */
export async function exportBudgetPdf(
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
): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(
    doc,
    budget.name,
    `${budget.year} · ${budget.year_type} · ${budget.type} · status: ${budget.status}`,
  );

  doc.setFontSize(10);
  const lines = [
    `Account: ${budget.account_name ?? budget.accounts?.name ?? 'Org-wide'}`,
    `Opening balance: ${money(budget.opening_balance ?? 0, unicodeFont)}`,
    `Total budgeted: ${money(summary.totalBudgeted, unicodeFont)}`,
    `Total previous actual: ${money(summary.totalPrevious, unicodeFont)}`,
    `Total actual expense: ${money(summary.totalActualExpense, unicodeFont)}`,
    `Variance (actual - budgeted): ${money(summary.variance, unicodeFont)}`,
    `Utilisation: ${summary.utilizationPercent.toFixed(1)}%`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, y + index * 14));

  autoTable(doc, {
    startY: y + lines.length * 14 + 10,
    head: [
      ['Account', 'Budgeted', 'Previous actual', 'Actual income', 'Actual expense', 'Variance'],
    ],
    body: items.map((item) => {
      const actualExpense = item.actual_expense ?? 0;
      return [
        item.account_name ?? item.account_id,
        money(item.budgeted_amount, unicodeFont),
        money(item.previous_actual, unicodeFont),
        money(item.actual_income ?? 0, unicodeFont),
        money(actualExpense, unicodeFont),
        money(actualExpense - item.budgeted_amount, unicodeFont),
      ];
    }),
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  saveReport(doc, organisation, `cashflow-budget-${timestampSuffix()}.pdf`);
}

/** Shared shape of the monthly report (see `features/cashbook/monthly/monthlyReport.ts`). */
export interface MonthlyReportPdfInput {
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
 * `monthly_pdf_export.dart` — the monthly cash book report. A single-month scope
 * renders the summary + that month's transactions table + account breakdown
 * tables; the `'all'` scope adds a 12-month overview table (with totals footer)
 * and one section per month that had activity: all transactions of the month,
 * then the receipts/expenses by account.
 */
export async function exportMonthlyReportPdf(report: MonthlyReportPdfInput, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, report.title, report.subtitle);

  doc.setFontSize(10);
  const lines = [
    `Opening balance: ${money(report.totals.openingBalance, unicodeFont)}`,
    `Receipts: ${money(report.totals.receipts, unicodeFont)}`,
    `Expenses: ${money(report.totals.expenses, unicodeFont)}`,
    `Closing balance: ${money(report.totals.closingBalance, unicodeFont)}`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, y + index * 14));

  const isYear = report.months.length > 1;
  let cursor = y + lines.length * 14 + 10;

  if (isYear) {
    autoTable(doc, {
      startY: cursor,
      head: [['Month', 'Opening', 'Receipts', 'Expenses', 'Closing']],
      body: report.months.map((month) => [
        month.label,
        money(month.openingBalance, unicodeFont),
        money(month.receipts, unicodeFont),
        money(month.expenses, unicodeFont),
        money(month.closingBalance, unicodeFont),
      ]),
      foot: [
        [
          'Total',
          money(report.totals.openingBalance, unicodeFont),
          money(report.totals.receipts, unicodeFont),
          money(report.totals.expenses, unicodeFont),
          money(report.totals.closingBalance, unicodeFont),
        ],
      ],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [37, 99, 235] },
      footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });
    cursor = finalY(doc) + 18;
  }

  const detail = isYear
    ? report.months.filter(
        (month) => month.receiptsByAccount.length > 0 || month.expensesByAccount.length > 0,
      )
    : report.months;

  const pageHeight = doc.internal.pageSize.getHeight();

  for (const month of detail) {
    if (isYear) {
      // Keep the month heading together with its tables.
      if (cursor > pageHeight - 140) {
        doc.addPage();
        cursor = 60;
      }
      doc.setFontSize(12);
      doc.text(month.label, 40, cursor);
      cursor += 10;
    }

    // All transactions of the month, oldest first, with a totals footer.
    const transactionBody = month.transactions.map((tx) => [
      formatDateDMY(tx.date),
      tx.description,
      tx.account,
      tx.typeLabel,
      tx.receipt === null ? '' : money(tx.receipt, unicodeFont),
      tx.expense === null ? '' : money(tx.expense, unicodeFont),
    ]);

    autoTable(doc, {
      startY: cursor,
      head: [['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense']],
      body: transactionBody.length ? transactionBody : [['No transactions', '', '', '', '', '']],
      foot: [
        [
          'Total',
          '',
          '',
          '',
          money(month.receipts, unicodeFont),
          money(month.expenses, unicodeFont),
        ],
      ],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [37, 99, 235] },
      footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
      columnStyles: {
        4: { halign: 'right' },
        5: { halign: 'right' },
      },
    });

    const receiptsBody = month.receiptsByAccount.map((row) => [
      row.account,
      money(row.amount, unicodeFont),
    ]);
    const expensesBody = month.expensesByAccount.map((row) => [
      row.account,
      money(row.amount, unicodeFont),
    ]);

    autoTable(doc, {
      startY: finalY(doc) + 12,
      head: [['Receipts by account', 'Amount']],
      body: receiptsBody.length ? receiptsBody : [['No receipts', money(0, unicodeFont)]],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [22, 163, 74] },
      columnStyles: { 1: { halign: 'right' } },
    });

    autoTable(doc, {
      startY: finalY(doc) + 10,
      head: [['Expenses by account', 'Amount']],
      body: expensesBody.length ? expensesBody : [['No expenses', money(0, unicodeFont)]],
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [220, 38, 38] },
      columnStyles: { 1: { halign: 'right' } },
    });

    cursor = finalY(doc) + 18;
  }

  const slug = report.scope === 'all' ? 'all' : String(report.scope).padStart(2, '0');
  saveReport(doc, organisation, `cashflow-monthly-report-${report.year}-${slug}-${timestampSuffix()}.pdf`);
}

/** Shared shape of the cash-book report (see `features/cashbook/cashbookReport.ts`). */
export interface CashbookReportPdfInput {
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
 * Cash-book report (`export_utility.dart` → `generateCashbookPdf`) — the summary
 * block, one row per entry with separate receipt/expense columns and a totals
 * footer, then the monthly totals table.
 */
export async function exportCashbookReportPdf(report: CashbookReportPdfInput, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, report.title, report.subtitle);

  doc.setFontSize(10);
  const lines = [
    `Opening balance: ${money(report.summary.openingBalance, unicodeFont)}`,
    `New income (receipts): ${money(report.summary.newIncome, unicodeFont)}`,
    `Total income: ${money(report.summary.totalIncome, unicodeFont)}`,
    `Expenditure: ${money(report.summary.expenditure, unicodeFont)}`,
    `Balance: ${money(report.summary.balance, unicodeFont)}`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, y + index * 14));

  autoTable(doc, {
    startY: y + lines.length * 14 + 10,
    head: [['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense']],
    body: report.entries.map((row) => [
      formatDateDMY(row.date),
      row.description,
      row.account,
      row.typeLabel,
      row.receipt === null ? '' : money(row.receipt, unicodeFont),
      row.expense === null ? '' : money(row.expense, unicodeFont),
    ]),
    foot: [
      [
        'Total',
        '',
        '',
        '',
        money(report.summary.newIncome, unicodeFont),
        money(report.summary.expenditure, unicodeFont),
      ],
    ],
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
    footStyles: { fillColor: [241, 245, 249], textColor: 15, fontStyle: 'bold' },
    columnStyles: {
      4: { halign: 'right' },
      5: { halign: 'right' },
    },
  });

  if (report.months.length > 0) {
    autoTable(doc, {
      startY: finalY(doc) + 16,
      head: [['Month', 'Opening', 'Receipts', 'Expenses', 'Closing']],
      body: report.months.map((month) => [
        month.label,
        money(month.openingBalance, unicodeFont),
        money(month.receipts, unicodeFont),
        money(month.expenses, unicodeFont),
        money(month.closingBalance, unicodeFont),
      ]),
      ...PDF_OPTIONS(unicodeFont),
      headStyles: { fillColor: [37, 99, 235] },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });
  }

  saveReport(doc, organisation, `cashflow-cashbook-report-${report.year}-${timestampSuffix()}.pdf`);
}

/** Generic table PDF used by the cash-book / accounts exports. */
export async function exportTablePdf({
  title,
  subtitle,
  head,
  body,
  filenamePrefix,
}: {
  title: string;
  subtitle: string;
  head: string[];
  body: (string | number)[][];
  filenamePrefix: string;
}, organisation = ''): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, title, subtitle);
  autoTable(doc, {
    startY: y,
    head: [head],
    body,
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
  });
  saveReport(doc, organisation, `${filenamePrefix}-${timestampSuffix()}.pdf`);
}

/** Re-exported for callers that already depend on the export module. */
export { downloadBlob };

