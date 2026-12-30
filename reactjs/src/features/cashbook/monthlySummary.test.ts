import { describe, expect, it } from 'vitest';
import {
  chartTotals,
  computeAnnualChart,
  computeMonthlySummary,
  computeMonthlyTotals,
  groupEntriesByMonth,
  parseMonthKey,
  sumEntryTotals,
} from './monthlySummary';
import type { Entry } from '@/types';

/** Minimal entry factory — only the fields the aggregation reads. */
function entry(partial: Partial<Entry> & Pick<Entry, 'date' | 'amount' | 'type'>): Entry {
  return {
    id: partial.id ?? `${partial.date}-${partial.amount}-${partial.type}`,
    account_id: partial.account_id ?? 'acc-1',
    description: partial.description ?? null,
    ...partial,
  } as Entry;
}

describe('groupEntriesByMonth', () => {
  it('buckets entries by YYYY-MM', () => {
    const groups = groupEntriesByMonth([
      entry({ date: '2025-01-05', amount: 100, type: 'debit' }),
      entry({ date: '2025-01-20', amount: 50, type: 'credit' }),
      entry({ date: '2025-02-01', amount: 10, type: 'debit' }),
    ]);

    expect([...groups.keys()]).toEqual(['2025-01', '2025-02']);
    expect(groups.get('2025-01')).toHaveLength(2);
  });
});

describe('computeMonthlyTotals (monthlyTotalsProvider)', () => {
  it('chains openings from the year opening balance and leaves empty months out', () => {
    const totals = computeMonthlyTotals(
      [
        entry({ date: '2025-01-10', amount: 1_000, type: 'debit' }),
        entry({ date: '2025-01-15', amount: 400, type: 'credit' }),
        entry({ date: '2025-03-02', amount: 200, type: 'credit' }),
      ],
      5_000,
    );

    // January opens at the year opening balance.
    expect(totals['2025-01']).toEqual({
      receipts: 1_000,
      expenses: 400,
      openingBalance: 5_000,
      balance: 5_600,
    });
    // February has no entries — the provider does not zero-fill.
    expect(totals['2025-02']).toBeUndefined();
    // March chains from January's closing balance.
    expect(totals['2025-03']).toEqual({
      receipts: 0,
      expenses: 200,
      openingBalance: 5_600,
      balance: 5_400,
    });
  });
});

describe('computeMonthlySummary (§5.2)', () => {
  it('matches yearOpening + priorNet, receipts, expenses and closing', () => {
    const entries = [
      entry({ date: '2025-01-01', amount: 1_000, type: 'debit', account_id: 'a' }),
      entry({ date: '2025-02-01', amount: 300, type: 'credit', account_id: 'b' }),
      entry({ date: '2025-03-05', amount: 700, type: 'debit', account_id: 'a' }),
      entry({ date: '2025-03-06', amount: 200, type: 'credit', account_id: 'b' }),
      entry({ date: '2025-04-01', amount: 9_999, type: 'debit' }), // out of month
    ];

    const summary = computeMonthlySummary(entries, 2_000, 2025, 3);

    expect(summary.monthKey).toBe('2025-03');
    // priorNet = 1_000 (debit) - 300 (credit) = 700
    expect(summary.openingBalance).toBe(2_700);
    expect(summary.receipts).toBe(700);
    expect(summary.expenses).toBe(200);
    expect(summary.closingBalance).toBe(3_200);
    expect(summary.receiptsByAccount).toEqual({ a: 700 });
    expect(summary.expensesByAccount).toEqual({ b: 200 });
  });
});

describe('computeAnnualChart (annualChartProvider)', () => {
  it('returns 12 items with January seeded from the year opening balance', () => {
    const items = computeAnnualChart(
      [
        entry({ date: '2025-01-31', amount: 500, type: 'debit' }),
        entry({ date: '2025-02-28', amount: 100, type: 'credit' }),
      ],
      1_000,
      2025,
    );

    expect(items).toHaveLength(12);
    expect(items[0]).toMatchObject({
      month: 1,
      monthLabel: 'Jan',
      openingBalance: 1_000,
      receipts: 500,
      expenses: 0,
      closingBalance: 1_500,
    });
    expect(items[1]).toMatchObject({ month: 2, openingBalance: 1_500, closingBalance: 1_400 });
    expect(items[11]).toMatchObject({ month: 12, closingBalance: 1_400 });
  });

  it('aggregates the dashboard KPIs like _DashboardSummaryCards', () => {
    const items = computeAnnualChart(
      [
        entry({ date: '2025-01-01', amount: 500, type: 'debit' }),
        entry({ date: '2025-02-01', amount: 200, type: 'credit' }),
      ],
      1_000,
      2025,
    );

    expect(chartTotals(items)).toEqual({
      openingBalance: 1_000,
      newReceipts: 500,
      totalExpenses: 200,
      totalIncome: 1_500,
      netBalance: 1_300,
    });
  });

  it('falls back to zero when there is no data', () => {
    expect(chartTotals([])).toEqual({
      openingBalance: 0,
      newReceipts: 0,
      totalExpenses: 0,
      totalIncome: 0,
      netBalance: 0,
    });
  });
});

describe('sumEntryTotals (cash-book list totals)', () => {
  it('sums debits as income and credits as expenditure', () => {
    const totals = sumEntryTotals([
      entry({ date: '2025-01-05', amount: 1_000, type: 'debit' }),
      entry({ date: '2025-01-20', amount: 250, type: 'debit' }),
      entry({ date: '2025-02-01', amount: 400, type: 'credit' }),
    ]);

    expect(totals).toEqual({ income: 1_250, expenses: 400, net: 850 });
  });

  it('returns zeros for an empty list', () => {
    expect(sumEntryTotals([])).toEqual({ income: 0, expenses: 0, net: 0 });
  });

  it('rounds away float dust and can go negative', () => {
    const totals = sumEntryTotals([
      entry({ date: '2025-01-01', amount: 0.1, type: 'debit' }),
      entry({ date: '2025-01-02', amount: 0.2, type: 'debit' }),
      entry({ date: '2025-01-03', amount: 1.05, type: 'credit' }),
    ]);

    expect(totals).toEqual({ income: 0.3, expenses: 1.05, net: -0.75 });
  });
});

describe('parseMonthKey', () => {
  it('splits a YYYY-MM key', () => {
    expect(parseMonthKey('2025-03')).toEqual({ year: 2025, month: 3 });
  });
});
