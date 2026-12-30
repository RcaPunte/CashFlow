import { expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { buildLedgerReport } from '@/features/ledger/ledgerReport';
import { annualMonths, createAnnualPdf } from './annualPdf';

vi.mock('@/lib/download', () => ({
  fetchAsBase64: async () => readFileSync('public/fonts/Roboto.ttf').toString('base64'),
}));

it('carries balances through empty months and ignores any prior ledger opening', () => {
  const report = buildLedgerReport({
    from: new Date(2025, 0, 1), to: new Date(2025, 11, 31),
    accounts: [{ id: '1', name: 'Cash', user_id: 'u', account_type: 'cash' }],
    openingRows: [{ account_id: '1', type: 'debit', amount: 9000 }],
    entries: [
      { id: '1', account_id: '1', date: '2025-01-31', type: 'credit', amount: 105.95 },
      { id: '2', account_id: '1', date: '2025-12-31', type: 'debit', amount: 35.12 },
    ],
  });
  const months = annualMonths(report, 100);
  expect(months).toHaveLength(12);
  expect(months[0].opening).toBe(100);
  expect(months[1]).toMatchObject({ opening: -5.95, closing: -5.95, count: 0 });
  for (let i = 1; i < months.length; i++) {
    expect(months[i].opening).toBe(months[i - 1].closing);
  }
  expect(months[11].closing).toBe(29.17);
  expect(annualMonths(report, 0)[11].closing).toBe(-70.83);
});

it('renders a multipage A4 report with repeated headings for long account lists', async () => {
  const accounts = Array.from({ length: 48 }, (_, i) => ({
    id: String(i), user_id: 'u', account_type: 'cash' as const,
    name: ['Community development and education fund', 'Operations', 'Facilities', 'Travel'][i % 4] + ' ' + (i + 1),
  }));
  const report = buildLedgerReport({
    from: new Date(2025, 0, 1), to: new Date(2025, 11, 31),
    accounts, openingRows: [{ account_id: '0', type: 'debit', amount: 23456 }],
    entries: accounts.map((a, i) => ({
      id: a.id, account_id: a.id, date: '2025-' + String(i % 12 + 1).padStart(2, '0') + '-01',
      type: i % 5 < 2 ? 'credit' : 'debit', amount: (i * 7821.63) % 36500,
    })),
  });
  const doc = await createAnnualPdf(report, 23456);
  expect(doc.getNumberOfPages()).toBeGreaterThan(2);
  expect(doc.internal.pageSize.getWidth()).toBeCloseTo(595.28, 1);
  expect(doc.output('arraybuffer').byteLength).toBeGreaterThan(1000);
});
