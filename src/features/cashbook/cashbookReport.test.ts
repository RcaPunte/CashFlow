import { describe, expect, it } from 'vitest';
import {
  buildCashbookReport,
  cashbookReportCsvRows,
  describeCashbookFilter,
} from './cashbookReport';
import type { MonthTotals } from './monthlySummary';
import type { CashbookFilter, Entry } from '@/types';

const baseFilter: CashbookFilter = {
  sort: 'date_desc',
  type: 'all',
  search: '',
  fromDate: null,
  toDate: null,
};

/** Minimal entry factory — only the fields the report reads. */
function entry(partial: Partial<Entry> & Pick<Entry, 'date' | 'amount' | 'type'>): Entry {
  return {
    id: partial.id ?? `${partial.date}-${partial.amount}`,
    account_id: 'acc-1',
    description: partial.description ?? null,
    ...partial,
  } as Entry;
}

const entries: Entry[] = [
  entry({
    date: '2025-01-05',
    amount: 1_000,
    type: 'debit',
    description: 'Salary',
    accounts: { name: 'Cash' },
  }),
  entry({ date: '2025-01-20', amount: 250, type: 'credit', description: null }),
];

const monthlyTotals: Record<string, MonthTotals> = {
  // Deliberately out of order — the report sorts oldest month first.
  '2025-03': { receipts: 0, expenses: 200, openingBalance: 5_000, balance: 4_800 },
  '2025-01': { receipts: 1_000, expenses: 250, openingBalance: 4_000, balance: 4_750 },
};

function report(overrides: Partial<Parameters<typeof buildCashbookReport>[0]> = {}) {
  return buildCashbookReport({
    entries,
    year: 2025,
    openingBalance: 4_000,
    monthlyTotals,
    filter: baseFilter,
    ...overrides,
  });
}

describe('describeCashbookFilter', () => {
  it('describes the default filter', () => {
    expect(describeCashbookFilter(baseFilter, 2025)).toBe('All types · 2025');
  });

  it('lists type, date range and search text', () => {
    expect(
      describeCashbookFilter(
        {
          ...baseFilter,
          type: 'debit',
          fromDate: new Date(2025, 0, 5),
          toDate: new Date(2025, 0, 31),
          search: ' salary ',
        },
        2025,
      ),
    ).toBe('Receipts only · 05/01/2025 – 31/01/2025 · Search: "salary" · 2025');
  });

  it('handles single-sided date bounds', () => {
    expect(describeCashbookFilter({ ...baseFilter, fromDate: new Date(2025, 0, 5) }, 2025)).toBe(
      'All types · From 05/01/2025 · 2025',
    );
    expect(
      describeCashbookFilter({ ...baseFilter, type: 'credit', toDate: new Date(2025, 0, 31) }, 2025),
    ).toBe('Expenses only · Up to 31/01/2025 · 2025');
  });
});

describe('buildCashbookReport', () => {
  it('maps entries to receipt / expense columns', () => {
    expect(report().entries).toEqual([
      {
        date: '2025-01-05',
        description: 'Salary',
        account: 'Cash',
        typeLabel: 'Receipt',
        receipt: 1_000,
        expense: null,
      },
      {
        date: '2025-01-20',
        description: '',
        account: '',
        typeLabel: 'Expense',
        receipt: null,
        expense: 250,
      },
    ]);
  });

  it('computes the exportCashBookToExcel summary block', () => {
    const result = report();
    expect(result.title).toBe('Cash book report');
    expect(result.subtitle).toBe('All types · 2025');
    expect(result.summary).toEqual({
      openingBalance: 4_000,
      newIncome: 1_000,
      totalIncome: 5_000,
      expenditure: 250,
      balance: 4_750,
    });
  });

  it('orders the monthly totals oldest month first', () => {
    expect(report().months).toEqual([
      {
        monthKey: '2025-01',
        label: 'January 2025',
        openingBalance: 4_000,
        receipts: 1_000,
        expenses: 250,
        closingBalance: 4_750,
      },
      {
        monthKey: '2025-03',
        label: 'March 2025',
        openingBalance: 5_000,
        receipts: 0,
        expenses: 200,
        closingBalance: 4_800,
      },
    ]);
  });

  it('handles an empty list without NaN balances', () => {
    const result = report({ entries: [], monthlyTotals: {} });
    expect(result.entries).toEqual([]);
    expect(result.months).toEqual([]);
    expect(result.summary).toEqual({
      openingBalance: 4_000,
      newIncome: 0,
      totalIncome: 4_000,
      expenditure: 0,
      balance: 4_000,
    });
  });
});

describe('cashbookReportCsvRows', () => {
  it('lays out summary, entries with a TOTAL row and the monthly totals', () => {
    const rows = cashbookReportCsvRows(report());

    expect(rows.slice(0, 9)).toEqual([
      ['Cash book report', 'All types · 2025'],
      [],
      ['Opening balance', 4_000],
      ['New income (receipts)', 1_000],
      ['Total income', 5_000],
      ['Expenditure', 250],
      ['Balance', 4_750],
      [],
      ['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense'],
    ]);
    expect(rows[9]).toEqual(['2025-01-05', 'Salary', 'Cash', 'Receipt', 1_000, '']);
    expect(rows[10]).toEqual(['2025-01-20', '', '', 'Expense', '', 250]);
    expect(rows[11]).toEqual(['TOTAL', '', '', '', 1_000, 250]);
    expect(rows).toContainEqual(['Monthly totals']);
    expect(rows).toContainEqual(['Month', 'Opening', 'Receipts', 'Expenses', 'Closing']);
    expect(rows[rows.length - 1]).toEqual(['March 2025', 5_000, 0, 200, 4_800]);
  });

  it('omits the monthly totals block when there are no months', () => {
    const rows = cashbookReportCsvRows(report({ monthlyTotals: {} }));
    expect(rows).not.toContainEqual(['Monthly totals']);
    expect(rows[rows.length - 1]).toEqual(['TOTAL', '', '', '', 1_000, 250]);
  });
});
