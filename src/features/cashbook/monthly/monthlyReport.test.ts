import { describe, expect, it } from 'vitest';
import {
  buildMonthlyReport,
  monthlyReportCsvRows,
  monthlyReportSlug,
  reportDetailMonths,
} from './monthlyReport';
import type { Entry } from '@/types';

/** Minimal entry factory — only the fields the report reads. */
function entry(partial: Partial<Entry> & Pick<Entry, 'date' | 'amount' | 'type'>): Entry {
  return {
    id: partial.id ?? `${partial.date}-${partial.amount}-${partial.type}`,
    account_id: partial.account_id ?? 'acc-1',
    description: partial.description ?? null,
    ...partial,
  } as Entry;
}

const entries: Entry[] = [
  entry({ date: '2025-01-10', amount: 1_000, type: 'debit', account_id: 'a' }),
  entry({ date: '2025-01-15', amount: 400, type: 'credit', account_id: 'b' }),
  entry({ date: '2025-03-02', amount: 200, type: 'credit', account_id: 'b' }),
  entry({ date: '2025-03-20', amount: 700, type: 'debit', account_id: 'a' }),
  entry({ date: '2025-03-21', amount: 100, type: 'debit', account_id: 'c' }),
];

const accountNames = { a: 'Cash', b: 'Bank', c: 'Petty' };

function report(scope: Parameters<typeof buildMonthlyReport>[0]['scope']) {
  return buildMonthlyReport({
    entries,
    yearOpeningBalance: 5_000,
    year: 2025,
    scope,
    accountNames,
  });
}

describe('buildMonthlyReport — single month', () => {
  it('builds the January statement', () => {
    const january = report(1);

    expect(january.title).toBe('Monthly cash book report');
    expect(january.subtitle).toBe('January 2025');
    expect(january.totals).toEqual({
      openingBalance: 5_000,
      receipts: 1_000,
      expenses: 400,
      closingBalance: 5_600,
    });
    expect(january.months).toHaveLength(1);
    expect(january.months[0]).toMatchObject({
      monthKey: '2025-01',
      month: 1,
      shortLabel: 'Jan',
      label: 'January 2025',
      openingBalance: 5_000,
      receipts: 1_000,
      expenses: 400,
      closingBalance: 5_600,
    });
    expect(january.months[0].receiptsByAccount).toEqual([
      { accountId: 'a', account: 'Cash', amount: 1_000 },
    ]);
    expect(january.months[0].expensesByAccount).toEqual([
      { accountId: 'b', account: 'Bank', amount: 400 },
    ]);
  });

  it('sorts account rows by amount, largest first', () => {
    const march = report(3);
    expect(march.months[0].receiptsByAccount).toEqual([
      { accountId: 'a', account: 'Cash', amount: 700 },
      { accountId: 'c', account: 'Petty', amount: 100 },
    ]);
  });

  it('lists every transaction of the month, oldest first', () => {
    expect(report(1).months[0].transactions).toEqual([
      {
        id: '2025-01-10-1000-debit',
        date: '2025-01-10',
        description: '',
        account: 'Cash',
        type: 'debit',
        typeLabel: 'Receipt',
        amount: 1_000,
        receipt: 1_000,
        expense: null,
      },
      {
        id: '2025-01-15-400-credit',
        date: '2025-01-15',
        description: '',
        account: 'Bank',
        type: 'credit',
        typeLabel: 'Expense',
        amount: 400,
        receipt: null,
        expense: 400,
      },
    ]);
  });

  it('orders transactions oldest first regardless of input order', () => {
    const july = buildMonthlyReport({
      entries: [
        entry({ date: '2025-07-20', amount: 20, type: 'credit', account_id: 'b' }),
        entry({ date: '2025-07-05', amount: 10, type: 'debit', account_id: 'a' }),
      ],
      yearOpeningBalance: 0,
      year: 2025,
      scope: 7,
      accountNames,
    });
    expect(july.months[0].transactions.map((tx) => tx.date)).toEqual(['2025-07-05', '2025-07-20']);
  });

  it('falls back to the joined account name, then to the id', () => {
    const may = buildMonthlyReport({
      entries: [
        entry({
          date: '2025-05-01',
          amount: 50,
          type: 'debit',
          account_id: 'x',
          accounts: { name: 'Joined' },
        }),
        entry({ date: '2025-05-02', amount: 25, type: 'debit', account_id: 'y' }),
      ],
      yearOpeningBalance: 0,
      year: 2025,
      scope: 5,
    });

    expect(may.months[0].receiptsByAccount).toEqual([
      { accountId: 'x', account: 'Joined', amount: 50 },
      { accountId: 'y', account: 'y', amount: 25 },
    ]);
  });
});

describe('buildMonthlyReport — all months', () => {
  it('chains the opening balance through all 12 months', () => {
    const year = report('all');

    expect(year.subtitle).toBe('All months (Jan – Dec 2025)');
    expect(year.months).toHaveLength(12);
    expect(year.months[0]).toMatchObject({
      monthKey: '2025-01',
      openingBalance: 5_000,
      receipts: 1_000,
      expenses: 400,
      closingBalance: 5_600,
    });
    // February has no entries — it carries January's closing balance.
    expect(year.months[1]).toMatchObject({
      monthKey: '2025-02',
      shortLabel: 'Feb',
      openingBalance: 5_600,
      receipts: 0,
      expenses: 0,
      closingBalance: 5_600,
      receiptsByAccount: [],
      expensesByAccount: [],
    });
    expect(year.months[2]).toMatchObject({
      monthKey: '2025-03',
      openingBalance: 5_600,
      receipts: 800,
      expenses: 200,
      closingBalance: 6_200,
    });
    expect(year.months[11]).toMatchObject({ monthKey: '2025-12', closingBalance: 6_200 });
  });

  it('totals the year from January opening to December closing', () => {
    expect(report('all').totals).toEqual({
      openingBalance: 5_000,
      receipts: 1_800,
      expenses: 600,
      closingBalance: 6_200,
    });
  });

  it('lists only months with activity for the detail blocks', () => {
    const year = report('all');
    expect(reportDetailMonths(year).map((month) => month.monthKey)).toEqual([
      '2025-01',
      '2025-03',
    ]);
    // A single-month scope always gets its detail block, even when empty.
    expect(reportDetailMonths(report(2)).map((month) => month.monthKey)).toEqual(['2025-02']);
  });

  it('buckets every transaction into its own month', () => {
    const year = report('all');
    expect(year.months[0].transactions.map((tx) => tx.date)).toEqual(['2025-01-10', '2025-01-15']);
    expect(year.months[1].transactions).toEqual([]);
    expect(year.months[2].transactions.map((tx) => tx.date)).toEqual([
      '2025-03-02',
      '2025-03-20',
      '2025-03-21',
    ]);
  });
});

describe('monthlyReportSlug', () => {
  it('maps all → all and months to zero-padded numbers', () => {
    expect(monthlyReportSlug('all')).toBe('all');
    expect(monthlyReportSlug(3)).toBe('03');
    expect(monthlyReportSlug(12)).toBe('12');
  });
});

describe('monthlyReportCsvRows', () => {
  it('lays out the single-month block', () => {
    const rows = monthlyReportCsvRows(report(1));

    expect(rows.slice(0, 6)).toEqual([
      ['Monthly cash book report', 'January 2025'],
      [],
      ['Opening balance', 5_000],
      ['Receipts', 1_000],
      ['Expenses', 400],
      ['Closing balance', 5_600],
    ]);
    expect(rows).toContainEqual(['Receipts by account', 'Amount']);
    expect(rows).toContainEqual(['Cash', 1_000]);
    expect(rows).toContainEqual(['Expenses by account', 'Amount']);
    expect(rows).toContainEqual(['Bank', 400]);
    expect(rows).not.toContainEqual(['Month', 'Opening', 'Receipts', 'Expenses', 'Closing']);
    // Transactions come before the account roll-ups, with a TOTAL row.
    expect(rows).toContainEqual(['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense']);
    expect(rows).toContainEqual(['2025-01-10', '', 'Cash', 'Receipt', 1_000, '']);
    expect(rows).toContainEqual(['2025-01-15', '', 'Bank', 'Expense', '', 400]);
    expect(rows).toContainEqual(['TOTAL', '', '', '', 1_000, 400]);
    expect(rows.findIndex((row) => row[0] === 'Date')).toBeLessThan(
      rows.findIndex((row) => row[0] === 'Receipts by account'),
    );
  });

  it('adds the month overview and per-month blocks for all months', () => {
    const rows = monthlyReportCsvRows(report('all'));

    expect(rows).toContainEqual(['Month', 'Opening', 'Receipts', 'Expenses', 'Closing']);
    expect(rows).toContainEqual(['January 2025', 5_000, 1_000, 400, 5_600]);
    expect(rows).toContainEqual(['February 2025', 5_600, 0, 0, 5_600]);
    expect(rows).toContainEqual(['Total', 5_000, 1_800, 600, 6_200]);
    // Detail blocks only for months that moved money.
    expect(rows).toContainEqual(['March 2025']);
    expect(rows).not.toContainEqual(['February 2025']);
    expect(rows).toContainEqual(['Petty', 100]);
    // Each detail month lists its transactions + TOTAL before the roll-ups.
    expect(rows).toContainEqual(['2025-03-20', '', 'Cash', 'Receipt', 700, '']);
    expect(rows).toContainEqual(['TOTAL', '', '', '', 800, 200]);
  });
});
