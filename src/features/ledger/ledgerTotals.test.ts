import { expect, it } from 'vitest';
import { fetchPages } from '@/lib/fetchPages';
import { accountTotals, selectLedger } from './ledgerTotals';
import { buildLedgerSummaryReport } from './ledgerReport';
import { defaultLedgerFilters, withRunningBalance } from './hooks';
import type { Account, LedgerEntry } from '@/types';

function account(id: string, parent: string | null = null, name = id): Account {
  return { id, name, parent_account_id: parent, user_id: 'u', account_type: 'cash' };
}

const accounts = [account('leaf', 'child'), account('child', 'root'), account('root'), account('bank')];
const entries: LedgerEntry[] = [
  { id: '1', account_id: 'root', type: 'debit', amount: 50, date: '2024-01-01' },
  { id: '2', account_id: 'child', type: 'credit', amount: 12, date: '2024-03-31' },
  { id: '3', account_id: 'leaf', type: 'debit', amount: 20.25, date: '2024-12-31' },
  { id: '4', account_id: 'bank', type: 'credit', amount: 3, date: '2024-12-31' },
];
const period = {
  entries,
  allAccounts: [...accounts, account('old', null, 'root')],
  openingRows: [{ account_id: 'old', amount: 100, type: 'debit' as const }],
};

it('reconciles the selected year across Accounts, Ledger and A/C summary', () => {
  const filters = defaultLedgerFilters(2024);
  const summary = accountTotals(accounts, period);
  const ledger = selectLedger(accounts, period, filters.accountId);
  const result = withRunningBalance(ledger.entries, ledger.openingBalance, 'newest');
  const report = buildLedgerSummaryReport({ ...period, accounts, ...filters });
  expect([report.from, report.to]).toEqual(['2024-01-01', '2024-12-31']);
  expect([summary.receipts, summary.expenses]).toEqual([70.25, 15]);
  expect(result.totalReceipts).toBe(summary.receipts);
  expect(result.totalExpenses).toBe(summary.expenses);
  expect(report.totals).toEqual({
    receipts: summary.receipts, expenses: summary.expenses, transactions: 4,
    openingBalance: 100, closingBalance: result.closing,
  });
});

it('includes direct entries and grandchildren once in a filtered ledger', () => {
  const ledger = selectLedger(accounts, period, 'root');
  const result = withRunningBalance(ledger.entries, ledger.openingBalance, 'oldest');
  expect(result.closing).toBe(158.25);
  expect(accountTotals(accounts, period).totals.root).toEqual({
    in: result.totalReceipts, out: result.totalExpenses,
  });
});

it('reads all rows even when the database returns smaller pages', async () => {
  const source = Array.from({ length: 2105 }, (_, i) => i);
  const rows = await fetchPages(async (start, end) => ({
    data: source.slice(start, Math.min(start + 400, end + 1)), count: source.length, error: null,
  }));
  expect(rows).toEqual(source);
});
