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
}): Promise<void> {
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

  doc.save(`cashflow-ledger-${timestampSuffix()}.pdf`);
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

  doc.save(`cashflow-budget-${timestampSuffix()}.pdf`);
}

/** `monthly_pdf_export.dart` — a one-month statement with account breakdowns. */
export async function exportMonthlyPdf({
  year,
  monthLabel,
  summary,
  accountNames,
}: {
  year: number;
  monthLabel: string;
  summary: {
    openingBalance: number;
    receipts: number;
    expenses: number;
    closingBalance: number;
    receiptsByAccount: Record<string, number>;
    expensesByAccount: Record<string, number>;
  };
  accountNames: Record<string, string>;
}): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, `Monthly statement · ${monthLabel} ${year}`, 'CashFlow');

  doc.setFontSize(10);
  const lines = [
    `Opening balance: ${money(summary.openingBalance, unicodeFont)}`,
    `Receipts: ${money(summary.receipts, unicodeFont)}`,
    `Expenses: ${money(summary.expenses, unicodeFont)}`,
    `Closing balance: ${money(summary.closingBalance, unicodeFont)}`,
  ];
  lines.forEach((line, index) => doc.text(line, 40, y + index * 14));

  const receiptsBody = Object.entries(summary.receiptsByAccount).map(([id, amount]) => [
    accountNames[id] ?? id,
    money(amount, unicodeFont),
  ]);
  const expensesBody = Object.entries(summary.expensesByAccount).map(([id, amount]) => [
    accountNames[id] ?? id,
    money(amount, unicodeFont),
  ]);

  autoTable(doc, {
    startY: y + lines.length * 14 + 10,
    head: [['Receipts by account', 'Amount']],
    body: receiptsBody.length ? receiptsBody : [['No receipts', money(0, unicodeFont)]],
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [22, 163, 74] },
    columnStyles: { 1: { halign: 'right' } },
  });

  autoTable(doc, {
    startY: finalY(doc) + 14,
    head: [['Expenses by account', 'Amount']],
    body: expensesBody.length ? expensesBody : [['No expenses', money(0, unicodeFont)]],
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [220, 38, 38] },
    columnStyles: { 1: { halign: 'right' } },
  });

  doc.save(`cashflow-monthly-${year}-${monthLabel.toLowerCase()}.pdf`);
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
}): Promise<void> {
  const { doc, unicodeFont } = await createPdf();
  const y = header(doc, title, subtitle);
  autoTable(doc, {
    startY: y,
    head: [head],
    body,
    ...PDF_OPTIONS(unicodeFont),
    headStyles: { fillColor: [37, 99, 235] },
  });
  doc.save(`${filenamePrefix}-${timestampSuffix()}.pdf`);
}

/** Re-exported for callers that already depend on the export module. */
export { downloadBlob };

