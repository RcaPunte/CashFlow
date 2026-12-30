import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import * as XLSX from 'xlsx';
import { buildLedgerReport } from '@/features/ledger/ledgerReport';
import { createAnnualPdf } from './annualPdf';
import { statementWorkbook } from './statementWorkbook';

vi.mock('@/lib/download', () => ({
  fetchAsBase64: async () => readFileSync('public/fonts/Roboto.ttf').toString('base64'),
}));

const details = { organisation: 'Sample Centre for Community Education and Development', preparer: 'Sample preparer' };
const report = buildLedgerReport({
  from: new Date(2025, 0, 1), to: new Date(2025, 11, 31),
  accounts: ['Grants', 'Education', 'Operations', 'Facilities'].map((name, i) =>
    ({ id: String(i), name, user_id: 'u', account_type: 'cash' as const })),
  openingRows: [],
  entries: [90000,-50000,10000,-35000,-8000,10000,25000,-3500,47000,-4000,18000,-5500].map((n,i) => ({
    id: String(i), account_id: String(i % 4), type: n < 0 ? 'credit' : 'debit',
    amount: Math.abs(n), date: '2025-' + String(i + 1).padStart(2,'0') + '-01',
  })),
});

it('reconciles quarter, month and account totals after writing and reopening Excel', () => {
  const book = statementWorkbook(report, 23000, details);
  const file = XLSX.write(book, { type: 'array', bookType: 'xlsx' });
  const { Statement, Accounts } = XLSX.read(file).Sheets;
  expect(Statement.B13.v).toBe(23000);
  expect(Statement.E7.v).toBe(-33000);
  expect(Statement.F10.f).toBe('F9');
  expect(Statement.F10.v).toBe(Statement.F24.v);
  expect(Accounts.E9.v).toBe(Statement.E10.v);
  expect(Statement.F10.v).toBe(23000 + report.totals.receipts - report.totals.expenses);
});

it('adds a statement and quarterly schedule before the two annual schedules', async () => {
  const doc = await createAnnualPdf(report, 23000, new Date(2026,0,1), details);
  expect(doc.getNumberOfPages()).toBe(3);
});
