import autoTable from 'jspdf-autotable';
import { MONTH_LABELS } from '@/lib/date';
import { round2 } from '@/lib/utils';
import type { LedgerReport } from '@/features/ledger/ledgerReport';
import { createPdf } from './pdf';

const navy = '#132F46';
const teal = '#00796F';
const gold = '#C87A28';
const muted = '#52687A';
const number = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = (n: number) => n < 0 ? '(' + number.format(-n) + ')' : number.format(n || 0);

export function annualMonths(report: LedgerReport, openingBalance: number) {
  const months = MONTH_LABELS.map(month => ({
    month, count: 0, opening: 0, receipts: 0, expenses: 0, net: 0, closing: 0,
  }));
  for (const account of report.accounts) {
    for (const tx of account.transactions) {
      const row = months[Number(tx.date.slice(5, 7)) - 1];
      row.count++;
      row.receipts += tx.receipt ?? 0;
      row.expenses += tx.expense ?? 0;
    }
  }
  let balance = openingBalance;
  for (const row of months) {
    row.opening = balance;
    row.net = round2(row.receipts - row.expenses);
    balance = round2(balance + row.net);
    row.closing = balance;
  }
  return months;
}

export interface StatementDetails {
  organisation: string;
  preparer: string;
}

export function annualQuarters(months: ReturnType<typeof annualMonths>) {
  return ['Jan - Mar', 'Apr - Jun', 'Jul - Sep', 'Oct - Dec'].map((period, index) => {
    const group = months.slice(index * 3, index * 3 + 3);
    const receipts = round2(group.reduce((n, m) => n + m.receipts, 0));
    const expenses = round2(group.reduce((n, m) => n + m.expenses, 0));
    return {
      period, receipts, expenses, net: round2(receipts - expenses),
      count: group.reduce((n, m) => n + m.count, 0), closing: group[2].closing,
    };
  });
}

export async function createAnnualPdf(
  report: LedgerReport, openingBalance: number, generated = new Date(), details?: StatementDetails,
  organisation = details?.organisation ?? '',
) {
  const { doc, unicodeFont } = await createPdf();
  const year = report.from.slice(0, 4);
  const months = annualMonths(report, openingBalance);
  const totals = report.totals;
  const count = months.reduce((n, m) => n + m.count, 0);
  const net = round2(totals.receipts - totals.expenses);
  const closingBalance = round2(openingBalance + net);
  const date = generated.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const width = doc.internal.pageSize.getWidth();
  const right = width - 40;
  const span = right - 40;
  doc.setProperties({ title: 'Annual cash flow report | ' + year, author: 'CashFlow' });

  function text(value: string, x: number, y: number, size: number, color = navy,
    bold = false, align: 'left' | 'right' | 'center' = 'left', maxWidth = span) {
    doc.setFont('helvetica', bold ? 'bold' : 'normal').setFontSize(size).setTextColor(color);
    const w = doc.getTextWidth(value);
    if (w > maxWidth) doc.setFontSize(size * maxWidth / w);
    doc.text(value, x, y, { align });
  }

  function name(value: string, x: number, y: number, size: number, limit: number) {
    doc.setFont(unicodeFont ? 'Roboto' : 'helvetica', 'normal').setFontSize(size).setTextColor(navy);
    doc.setFontSize(Math.min(size, size * limit / Math.max(1, doc.getTextWidth(value))));
    doc.text(value, x, y);
  }

  if (details) {
    doc.setProperties({ title: 'Annual cash statement ' + year, author: details.organisation || 'CashFlow' });
    text('Annual cash statement', 40, 110, 29, navy, true);
    text(year, right, 110, 29, teal, true, 'right');
    text('1 January to 31 December ' + year + '     /     All accounts     /     Indian rupees (INR)', 40, 135, 11, muted);

    text('Cash reconciliation', 40, 181, 15, navy, true);
    const lines = [
      ['Opening balance at 1 January', openingBalance],
      ['Receipts', totals.receipts],
      ['Expenses', totals.expenses],
      ['Net cash flow', net],
      ['Closing balance at 31 December', closingBalance],
    ] as const;
    lines.forEach(([label, value], i) => {
      const y = 211 + 29 * i;
      const last = i === lines.length - 1;
      if (last) doc.setFillColor(navy).rect(40, y - 19, span, 30, 'F');
      else doc.setDrawColor('#DCE5EB').line(40, y + 9, right, y + 9);
      text(label, 50, y, 11, last ? '#FFFFFF' : navy, i >= 3);
      text(amount(value), right - 10, y, 11, last ? '#FFFFFF' : navy, i >= 3, 'right', 200);
    });

    text('Quarterly activity', 40, 379, 15, navy, true);
    table(395, 'Quarter', annualQuarters(months).map(q => [
      q.period, String(q.count), amount(q.receipts), amount(q.expenses), amount(q.net), amount(q.closing),
    ]), ['Year', String(count), amount(totals.receipts), amount(totals.expenses), amount(net), amount(closingBalance)]);

    text('Basis of preparation', 40, 567, 14, navy, true);
    text('This statement uses cashbook entries dated within the reporting year. Receipts increase cash', 40, 590, 10, muted);
    text('and expenses reduce it. The opening balance is the amount saved for ' + year + ', or zero if unset.', 40, 606, 10, muted);
    text('The following schedules show monthly cash flows and activity by account.', 40, 622, 10, muted);
    doc.setDrawColor('#8395A1').line(40, 708, 270, 708).line(320, 708, right, 708);
    text('Prepared by', 40, 726, 9, muted);
    text('Reviewed by', 320, 726, 9, muted);
    if (details.preparer) name(details.preparer, 40, 745, 11, 230);
    doc.addPage();
  }
  text(details ? 'Monthly cash flows' : 'Annual cash flow report', 40, 99, 27, navy, true);
  text('1 January to 31 December ' + year + '    /    All accounts', 40, 121, 11, muted);
  doc.setFillColor(navy).roundedRect(40, 142, span, 88, 4, 4, 'F');
  const metrics = [
    ['Opening balance', openingBalance],
    ['Net cash flow', net],
    ['Closing balance', closingBalance],
  ] as const;
  metrics.forEach(([label, value], i) => {
    const x = 56 + i * span / 3;
    text(label, x, 171, 10, '#BCE2DE');
    text(amount(value), x, 204, 18, '#FFFFFF', true, 'left', span / 3 - 25);
  });

  text('Monthly activity', 40, 265, 15, navy, true);
  for (const [label, color, x] of [['Receipts', teal, 407], ['Expenses', gold, 487]] as const) {
    doc.setFillColor(color).rect(x, 257, 8, 8, 'F');
    text(label, x + 13, 265, 9, muted);
  }
  const peak = Math.max(1, ...months.flatMap(m => [m.receipts, m.expenses]));
  const step = (span - 70) / 12;
  for (const fraction of [0, 0.5, 1]) {
    const y = 373 - 85 * fraction;
    doc.setDrawColor('#DCE5EB').line(110, y, right, y);
    text(number.format(peak * fraction), 103, y + 3, 8, muted, false, 'right', 63);
  }
  months.forEach((row, i) => {
    const x = 110 + step * (i + 0.5);
    doc.setFillColor(teal).rect(x - 10, 373, 9, -85 * row.receipts / peak, 'F');
    doc.setFillColor(gold).rect(x + 1, 373, 9, -85 * row.expenses / peak, 'F');
    text(row.month, x, 389, 8, muted, false, 'center');
  });

  function table(y: number, first: 'Month' | 'Quarter' | 'Account', rows: string[][], total: string[]) {
    autoTable(doc, {
      startY: y, margin: { left: 40, right: 40, top: 80, bottom: 70 },
      head: [[first, 'Entries', ...(first === 'Month' ? ['Opening balance'] : []),
        'Receipts', 'Expenses', 'Net flow', ...(first === 'Account' ? [] : ['Closing'])]],
      body: rows, foot: [total], showFoot: 'lastPage', rowPageBreak: 'avoid',
      styles: { font: unicodeFont ? 'Roboto' : 'helvetica', fontStyle: 'normal',
        fontSize: 8.5, cellPadding: 6, halign: 'right', textColor: navy },
      headStyles: { fillColor: navy, textColor: '#FFFFFF', fontStyle: 'normal' },
      alternateRowStyles: { fillColor: '#F3F7F9' },
      footStyles: { fillColor: '#D9EFEB', textColor: navy, fontStyle: 'normal' },
      columnStyles: { 0: { cellWidth: first === 'Account' ? 132 : first === 'Month' ? 48 : 64 }, 1: { cellWidth: 46 } },
      didParseCell: ({ column, cell }) => {
        if (column.index === 0) cell.styles.halign = 'left';
        if (cell.section !== 'head' && column.index >= 2 && cell.text[0]?.length > 13) {
          cell.styles.fontSize = Math.min(8.5, 108 / cell.text[0].length);
        }
      },
    });
  }
  table(410, 'Month', months.map(m => [
    m.month, String(m.count), amount(m.opening), amount(m.receipts), amount(m.expenses), amount(m.net), amount(m.closing),
  ]), ['Year', String(count), amount(openingBalance), amount(totals.receipts),
    amount(totals.expenses), amount(net), amount(closingBalance)]);

  doc.addPage();
  text('Account activity', 40, 99, 24, navy, true);
  text('Each parent includes its sub-accounts. Entries are counted once.', 40, 121, 10, muted);
  text('The annual opening balance applies to the full report and is excluded from account activity.', 40, 138, 10, muted);
  table(162, 'Account', report.accounts.map(a => [
    a.account, String(a.transactions.length), amount(a.receipts), amount(a.expenses),
    amount(round2(a.receipts - a.expenses)),
  ]), ['All accounts', String(count), amount(totals.receipts), amount(totals.expenses),
    amount(net)]);

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFillColor(teal).rect(40, 34, 4, 15, 'F');
    if (organisation) name(organisation, 52, 46, 14, 328);
    else text('CashFlow', 52, 46, 14, navy, true);
    const section = details ? ['STATEMENT', 'MONTHLY'][page - 1] : page === 1 ? 'OVERVIEW' : undefined;
    text(year + '   /   ' + (section ?? 'ACCOUNTS') + '   /   INR', right, 45, 9, teal, true, 'right');
    doc.setDrawColor('#D3DEE5').line(40, 61, right, 61).line(40, 783, right, 783);
    text('Unaudited management report   /   INR   /   Negative amounts in parentheses', 40, 799, 8, muted);
    text('Generated ' + date, 40, 813, 8, muted);
    text(page + ' / ' + pages, right, 806, 9, navy, true, 'right');
  }
  return doc;
}

export async function exportAnnualPdf(report: LedgerReport, openingBalance: number, organisation = '') {
  const doc = await createAnnualPdf(report, openingBalance, new Date(), undefined, organisation);
  doc.save('CashFlow-Annual-Report-' + report.from.slice(0, 4) + '.pdf');
}
