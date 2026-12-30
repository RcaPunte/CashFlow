import * as XLSX from 'xlsx';
import type { LedgerReport } from '@/features/ledger/ledgerReport';
import { round2 } from '@/lib/utils';
import { annualMonths, annualQuarters, type StatementDetails } from './annualPdf';

const money = '#,##0.00;(#,##0.00);0.00';
const formula = (f: string, v: number): XLSX.CellObject => ({ t: 'n', f, v });

export function statementWorkbook(report: LedgerReport, opening: number, details: StatementDetails) {
  const year = report.from.slice(0, 4);
  const months = annualMonths(report, opening);
  const quarters = annualQuarters(months);
  const book = XLSX.utils.book_new();
  const heading = ['Annual cash statement', details.organisation || 'CashFlow'];
  const period = ['1 January to 31 December ' + year, 'Unaudited management statement (INR)'];
  const columns = ['Opening', 'Receipts', 'Expenses', 'Net cash flow', 'Closing'];
  const sheet = XLSX.utils.aoa_to_sheet([
    heading, period, ['Prepared by', details.preparer], [],
    ['Quarter', ...columns],
    ...quarters.map((q, i) => {
      const first = 13 + i * 3;
      const last = first + 2;
      const row = 6 + i;
      return [q.period, formula('B' + first, i ? quarters[i - 1].closing : opening),
        formula(`SUM(C${first}:C${last})`, q.receipts), formula(`SUM(D${first}:D${last})`, q.expenses),
        formula(`ROUND(C${row}-D${row},2)`, q.net), formula('F' + last, q.closing)];
    }),
    ['Annual total', formula('B6', opening), formula('SUM(C6:C9)', report.totals.receipts),
      formula('SUM(D6:D9)', report.totals.expenses),
      formula('ROUND(C10-D10,2)', round2(report.totals.receipts - report.totals.expenses)),
      formula('F9', months[11].closing)],
    [], ['Month', ...columns],
    ...months.map((m, i) => {
      const row = 13 + i;
      return [m.month, i ? formula('F' + (row - 1), months[i - 1].closing) : opening,
        round2(m.receipts), round2(m.expenses), formula(`ROUND(C${row}-D${row},2)`, m.net),
        formula(`ROUND(B${row}+E${row},2)`, m.closing)];
    }),
    [], ['Source', 'Cashbook entries for ' + year + ' and the saved annual opening balance.'],
  ]);
  const accounts = XLSX.utils.aoa_to_sheet([
    ['Account activity', heading[1]], period, [],
    ['Account', 'Entries', 'Receipts', 'Expenses', 'Net cash flow'],
    ...report.accounts.map((a, i) => [
      a.account, a.transactions.length, a.receipts, a.expenses,
      formula(`ROUND(C${5 + i}-D${5 + i},2)`, round2(a.receipts - a.expenses)),
    ]),
  ]);
  const end = report.accounts.length + 4;
  XLSX.utils.sheet_add_aoa(accounts, [['Total', ...['B', 'C', 'D', 'E'].map((col, i) => {
    const values = [months.reduce((n, m) => n + m.count, 0), report.totals.receipts,
      report.totals.expenses, round2(report.totals.receipts - report.totals.expenses)];
    return end > 4 ? formula(`SUM(${col}5:${col}${end})`, values[i]) : 0;
  })]], { origin: 'A' + (end + 1) });
  for (const [tab, title, width, count] of [
    [sheet, 'Statement', 30, 6], [accounts, 'Accounts', 48, 5],
  ] as const) {
    tab['!cols'] = Array.from({ length: count }, (_, i) => ({ wch: i ? 21 : width }));
    tab['!merges'] = (tab === sheet ? [1, 2, 3, 26] : [1, 2]).map(row =>
      XLSX.utils.decode_range('B' + row + ':' + (tab === sheet ? 'F' : 'E') + row));
    for (const [key, cell] of Object.entries(tab)) {
      if (cell.t === 'n' && !(tab === accounts && key.startsWith('B'))) cell.z = money;
    }
    XLSX.utils.book_append_sheet(book, tab, title);
  }
  return book;
}

export function exportStatementWorkbook(report: LedgerReport, opening: number, details: StatementDetails) {
  XLSX.writeFile(statementWorkbook(report, opening, details),
    'CashFlow-Annual-Statement-' + report.from.slice(0, 4) + '.xlsx');
}
