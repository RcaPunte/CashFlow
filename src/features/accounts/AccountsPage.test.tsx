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

vi.mock('../profile/organization', () => ({
  useOrganization: () => ({ name: 'Saved organisation', preparer: 'Alex' }),
}));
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
  const { fetchOpeningBalance } = await import('../cashbook/openingBalanceApi');
  vi.mocked(fetchOpeningBalance).mockResolvedValueOnce(350);
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('2025');
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(download).toHaveBeenCalledWith(expect.objectContaining({
    from: '2025-01-01',
    to: '2025-12-31',
    totals: { transactions: 2, openingBalance: 350, receipts: 100, expenses: 15, closingBalance: 435 },
  }), 'Saved organisation'));
  expect(screen.queryByRole('dialog')).toBeNull();
});

vi.mock('../cashbook/openingBalanceApi', () => ({ fetchOpeningBalance: vi.fn() }));
const { saveStatement } = vi.hoisted(() => ({ saveStatement: vi.fn() }));
vi.mock('@/export/annualPdf', () => ({
  exportAnnualPdf: vi.fn(),
  createAnnualPdf: vi.fn(async () => ({ save: saveStatement })),
}));

it.each([0, 350])('uses the selected year opening of %i without prior account balances', async (opening) => {
  const { fetchOpeningBalance } = await import('../cashbook/openingBalanceApi');
  vi.mocked(fetchOpeningBalance).mockResolvedValueOnce(opening);
  const { exportAnnualPdf } = await import('@/export/annualPdf');
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Annual report 2025 (PDF)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(exportAnnualPdf).toHaveBeenCalledWith(expect.objectContaining({
    from: '2025-01-01',
    to: '2025-12-31',
    totals: { openingBalance: 0, receipts: 100, expenses: 15, closingBalance: 85 },
  }), opening, 'Saved organisation'));
  expect(fetchOpeningBalance).toHaveBeenCalledWith(2025);
});

vi.mock('@/export/statementWorkbook', () => ({ exportStatementWorkbook: vi.fn() }));

it('exports a separate statement using the annual opening once and the entered organisation', async () => {
  const { fetchOpeningBalance } = await import('../cashbook/openingBalanceApi');
  const { exportStatementWorkbook } = await import('@/export/statementWorkbook');
  vi.mocked(fetchOpeningBalance).mockResolvedValueOnce(350);
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Annual statement' }));
  expect(screen.getByLabelText(/Organisation/)).toHaveValue('Saved organisation');
  expect(screen.getByLabelText(/Prepared by/)).toHaveValue('Alex');
  fireEvent.change(screen.getByLabelText(/Organisation/), { target: { value: 'Example' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download Excel' }));
  await waitFor(() => expect(exportStatementWorkbook).toHaveBeenCalledWith(expect.objectContaining({
    from: '2025-01-01', to: '2025-12-31',
    totals: { openingBalance: 0, receipts: 100, expenses: 15, closingBalance: 85 },
  }), 350, { organisation: 'Example', preparer: 'Alex' }));
});

it('keeps both existing exporters available after downloading a separate annual statement', async () => {
  const { fetchOpeningBalance } = await import('../cashbook/openingBalanceApi');
  const { exportAnnualPdf } = await import('@/export/annualPdf');
  vi.clearAllMocks();
  vi.mocked(fetchOpeningBalance).mockResolvedValue(350);
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);

  fireEvent.click(screen.getByRole('button', { name: 'Annual statement' }));
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await waitFor(() => expect(saveStatement).toHaveBeenCalledWith('CashFlow-Annual-Statement-2025.pdf'));
  expect(exportAnnualPdf).not.toHaveBeenCalled();
  expect(download).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole('button', { name: 'Annual report 2025 (PDF)' }));
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(exportAnnualPdf).toHaveBeenCalledTimes(1));
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(download).toHaveBeenCalledTimes(1));
  expect(saveStatement).toHaveBeenCalledTimes(1);
});

it('allows a blank organisation for one download without changing the A/C default', async () => {
  const { fetchOpeningBalance } = await import('../cashbook/openingBalanceApi');
  const { exportAnnualPdf } = await import('@/export/annualPdf');
  vi.clearAllMocks();
  vi.mocked(fetchOpeningBalance).mockResolvedValue(0);
  render(<MemoryRouter><AccountsPage /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'Annual report 2025 (PDF)' }));
  fireEvent.change(screen.getByLabelText(/Organisation name/), { target: { value: '  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download' }));
  await waitFor(() => expect(exportAnnualPdf).toHaveBeenCalledWith(expect.anything(), 0, ''));
  fireEvent.click(screen.getByRole('button', { name: 'Export report' }));
  expect(screen.getByLabelText(/Organisation name/)).toHaveValue('Saved organisation');
  fireEvent.change(screen.getByLabelText(/Organisation name/), { target: { value: '  Example Trust  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Export' }));
  await waitFor(() => expect(download).toHaveBeenCalledWith(expect.anything(), 'Example Trust'));
});
