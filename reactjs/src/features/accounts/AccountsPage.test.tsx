import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import AccountsPage from './AccountsPage';

const { download, period, accounts } = vi.hoisted(() => {
  const accounts = [
    { id: 'p', name: 'Cash', parent_account_id: null },
    { id: 'c', name: 'Till', parent_account_id: 'p' },
  ];
  const period = {
    allAccounts: accounts,
    entries: [
      { id: '1', account_id: 'p', date: '2025-01-01', type: 'debit', amount: 100 },
      { id: '2', account_id: 'c', date: '2025-12-31', type: 'credit', amount: 15 },
    ],
  };
  return { download: vi.fn(), period, accounts };
});

vi.mock('@/hooks/useSelectedYear', () => ({ useSelectedYear: () => 2025 }));
vi.mock('./hooks', () => ({
  useAccounts: () => ({ data: accounts }),
  useDeleteAccount: () => ({}),
}));
vi.mock(import('../ledger/period'), async (original) => ({
  ...await original(),
  useLedgerPeriod: vi.fn().mockReturnValue({ data: period }),
}));
vi.mock('../ledger/hooks', () => ({
  useLedgerReportData: () => ({ data: { ...period, openingRows: [] } }),
}));
vi.mock('@/export/pdf', () => ({ exportLedgerSummaryPdf: download }));

it('exports the selected year from Accounts with child entries counted once', async () => {
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('2025');
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(download).toHaveBeenCalledWith(expect.objectContaining({
    from: '2025-01-01',
    to: '2025-12-31',
    totals: { transactions: 2, openingBalance: 0, receipts: 100, expenses: 15, closingBalance: 85 },
  })));
  expect(screen.queryByRole('dialog')).toBeNull();
});
