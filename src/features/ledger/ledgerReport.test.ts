import { describe, expect, it } from 'vitest';
import {
  buildLedgerReport,
  buildLedgerSummaryReport,
  ledgerReportCsvRows,
  ledgerReportSlug,
  ledgerSummaryCsvRows,
} from './ledgerReport';
import type { Account, LedgerEntry } from '@/types';

function account(partial: Partial<Account> & Pick<Account, 'id' | 'name'>): Account {
  return { account_type: 'cash', user_id: 'u1', parent_account_id: null, ...partial };
}

const accounts: Account[] = [
  account({ id: 'cash', name: 'Cash' }),
  account({ id: 'petty', name: 'Petty Cash', parent_account_id: 'cash' }),
  account({ id: 'bank', name: 'Bank', account_type: 'bank' }),
  account({ id: 'empty', name: 'Empty' }),
];

const openingRows = [
  { account_id: 'cash', amount: 5_000, type: 'debit' as const },
  { account_id: 'petty', amount: 200, type: 'debit' as const },
  { account_id: 'bank', amount: 1_000, type: 'credit' as const },
];

function entry(
  partial: Partial<LedgerEntry> &
    Pick<LedgerEntry, 'id' | 'date' | 'amount' | 'type' | 'account_id'>,
): LedgerEntry {
  return { description: null, accounts: null, ...partial } as LedgerEntry;
}

// Deliberately out of order — every statement lists oldest first.
const entries: LedgerEntry[] = [
  entry({ id: 'e4', date: '2025-02-20', amount: 50, type: 'credit', account_id: 'petty', description: 'Tea' }),
  entry({ id: 'e2', date: '2025-02-10', amount: 100, type: 'credit', account_id: 'cash', description: 'Rent' }),
  entry({ id: 'e3', date: '2025-02-15', amount: 800, type: 'debit', account_id: 'bank', description: 'Interest' }),
  entry({ id: 'e1', date: '2025-02-03', amount: 300, type: 'debit', account_id: 'cash', description: 'Salary', accounts: { name: 'Cash' } }),
];

const from = new Date(2025, 1, 1); // 01/02/2025
const to = new Date(2025, 1, 28); // 28/02/2025

function report(scope: 'all' | string = 'all') {
  return buildLedgerReport({ entries, openingRows, accounts, scope, from, to });
}

describe('buildLedgerReport — all accounts', () => {
  it('writes one section per A/C (sub-accounts rolled up), sorted by name', () => {
    const result = report();
    expect(result.title).toBe('Ledger / A/C report');
    expect(result.subtitle).toBe('All accounts · 01/02/2025 – 28/02/2025');
    expect(result.from).toBe('2025-02-01');
    expect(result.to).toBe('2025-02-28');
    // 'Petty Cash' is a sub-account of 'Cash', 'Empty' has no activity → left out.
    expect(result.accounts.map((section) => section.account)).toEqual(['Bank', 'Cash']);
  });

  it('computes opening, receipts, expenses and closing per A/C', () => {
    const [bank, cash] = report().accounts;
    expect(bank).toMatchObject({
      accountId: 'bank',
      openingBalance: -1_000,
      receipts: 800,
      expenses: 0,
      closingBalance: -200,
    });
    // Cash + Petty Cash on a single row: 5,000 + 200 opening, 100 + 50 expenses.
    expect(cash).toMatchObject({
      accountId: 'cash',
      openingBalance: 5_200,
      receipts: 300,
      expenses: 150,
      closingBalance: 5_350,
    });
  });

  it('keeps a sub-account visible when only it moved money', () => {
    const result = buildLedgerReport({
      entries: [
        entry({
          id: 'p1',
          date: '2025-02-04',
          amount: 120,
          type: 'credit',
          account_id: 'petty',
          accounts: { name: 'Petty Cash' },
        }),
      ],
      openingRows: [],
      accounts,
      scope: 'all',
      from,
      to,
    });
    expect(result.accounts.map((section) => section.account)).toEqual(['Cash']);
    expect(result.accounts[0]).toMatchObject({
      accountId: 'cash',
      openingBalance: 0,
      receipts: 0,
      expenses: 120,
      closingBalance: -120,
    });
  });

  it('totals the accounts into the summary block', () => {
    expect(report().totals).toEqual({
      openingBalance: 4_200,
      receipts: 1_100,
      expenses: 150,
      closingBalance: 5_150,
    });
  });

  it('lists each A/C transaction oldest first with a running balance', () => {
    const cash = report().accounts[1];
    expect(
      cash.transactions.map((tx) => [tx.date, tx.account, tx.typeLabel, tx.balance]),
    ).toEqual([
      ['2025-02-03', 'Cash', 'Receipt', 5_500],
      ['2025-02-10', 'Cash', 'Expense', 5_400],
      ['2025-02-20', 'Petty Cash', 'Expense', 5_350],
    ]);
    expect(cash.transactions[0]).toMatchObject({
      id: 'e1',
      description: 'Salary',
      account: 'Cash',
      amount: 300,
      receipt: 300,
      expense: null,
    });
    expect(cash.transactions[2]).toMatchObject({
      id: 'e4',
      account: 'Petty Cash',
      receipt: null,
      expense: 50,
    });
  });
});

describe('buildLedgerReport — single account', () => {
  it('rolls sub-accounts into the selected account', () => {
    const result = report('cash');
    expect(result.subtitle).toBe('Cash · 01/02/2025 – 28/02/2025');
    expect(result.accounts).toHaveLength(1);

    const cash = result.accounts[0];
    expect(cash).toMatchObject({
      accountId: 'cash',
      account: 'Cash',
      openingBalance: 5_200, // Cash 5,000 + Petty Cash 200
      receipts: 300,
      expenses: 150,
      closingBalance: 5_350,
    });
    // Petty Cash's entry is included and keeps its own account name.
    expect(cash.transactions.map((tx) => [tx.date, tx.account, tx.balance])).toEqual([
      ['2025-02-03', 'Cash', 5_500],
      ['2025-02-10', 'Cash', 5_400],
      ['2025-02-20', 'Petty Cash', 5_350],
    ]);
    expect(result.totals).toEqual({
      openingBalance: 5_200,
      receipts: 300,
      expenses: 150,
      closingBalance: 5_350,
    });
  });

  it('names unknown accounts from joined names, then the id', () => {
    const result = buildLedgerReport({
      entries: [
        entry({
          id: 'x',
          date: '2025-02-05',
          amount: 10,
          type: 'debit',
          account_id: 'ghost',
          accounts: { name: 'Joined' },
        }),
        entry({ id: 'y', date: '2025-02-06', amount: 5, type: 'debit', account_id: 'zz' }),
      ],
      openingRows: [
        { account_id: 'old', amount: 5, type: 'debit', accounts: { name: 'Old AC' } },
      ],
      accounts: [],
      scope: 'all',
      from,
      to,
    });

    expect(result.accounts.map((section) => section.account)).toEqual(['Joined', 'zz']);
    // An opening row for an A/C that is not part of the selected year is dropped.
    expect(result.accounts.some((section) => section.account === 'Old AC')).toBe(false);
  });
});

describe('buildLedgerReport across years (accounts are year-scoped)', () => {
  // The same A/C gets a new `accounts` row (new id) each year.
  const lastYearAccounts: Account[] = [
    account({ id: 'cash-2024', name: 'Cash', year: 2024 }),
    account({ id: 'petty-2024', name: 'Petty Cash', parent_account_id: 'cash-2024', year: 2024 }),
    account({ id: 'bank-2024', name: 'Bank', account_type: 'bank', year: 2024 }),
    account({ id: 'old-only-2024', name: 'Old Savings', year: 2024 }),
  ];
  const allAccounts = [...lastYearAccounts, ...accounts];

  // Opening balance = prior-year entries, which reference prior-year account ids.
  const priorYearOpening = [
    { account_id: 'cash-2024', amount: 5_000, type: 'debit' as const },
    { account_id: 'petty-2024', amount: 200, type: 'debit' as const },
    { account_id: 'bank-2024', amount: 1_000, type: 'credit' as const },
    { account_id: 'old-only-2024', amount: 9_000, type: 'debit' as const },
  ];

  it('merges prior-year openings into this year’s A/C — one row per A/C, none from last year', () => {
    const result = buildLedgerReport({
      entries,
      openingRows: priorYearOpening,
      accounts,
      allAccounts,
      scope: 'all',
      from,
      to,
    });

    // Only the selected year's A/Cs: no 'Old Savings' / '*-2024' rows.
    expect(result.accounts.map((section) => section.account)).toEqual(['Bank', 'Cash']);
    expect(result.accounts[1]).toMatchObject({
      accountId: 'cash',
      openingBalance: 5_200, // 2024 Cash 5,000 + 2024 Petty Cash 200
      receipts: 300,
      expenses: 150,
      closingBalance: 5_350,
    });
    expect(result.totals).toEqual({
      // The unmatched 'Old Savings' opening is not part of this year's A/Cs.
      openingBalance: 4_200,
      receipts: 1_100,
      expenses: 150,
      closingBalance: 5_150,
    });
  });

  it('gives a single selected account its prior-year opening', () => {
    const result = buildLedgerReport({
      entries,
      openingRows: priorYearOpening,
      accounts,
      allAccounts,
      scope: 'cash',
      from,
      to,
    });
    expect(result.accounts[0]).toMatchObject({
      accountId: 'cash',
      openingBalance: 5_200,
      closingBalance: 5_350,
    });
  });

  it('summary keeps one row per A/C with the prior-year openings merged', () => {
    const summary = buildLedgerSummaryReport({
      entries,
      openingRows: priorYearOpening,
      accounts,
      allAccounts,
      scope: 'all',
      from,
      to,
    });
    expect(summary.accounts).toEqual([
      {
        accountId: 'bank',
        account: 'Bank',
        transactions: 1,
        openingBalance: -1_000,
        receipts: 800,
        expenses: 0,
        closingBalance: -200,
      },
      {
        accountId: 'cash',
        account: 'Cash',
        transactions: 3,
        openingBalance: 5_200,
        receipts: 300,
        expenses: 150,
        closingBalance: 5_350,
      },
    ]);
    expect(summary.totals).toEqual({
      transactions: 4,
      openingBalance: 4_200,
      receipts: 1_100,
      expenses: 150,
      closingBalance: 5_150,
    });
  });

  it('falls back to a unique name match when the hierarchy changed', () => {
    // 2024 'Petty Cash' was a root; in 2025 it sits under Cash.
    const result = buildLedgerReport({
      entries: [],
      openingRows: [{ account_id: 'petty-root-2024', amount: 300, type: 'debit' }],
      accounts,
      allAccounts: [
        account({ id: 'petty-root-2024', name: 'Petty Cash', year: 2024 }),
        ...accounts,
      ],
      scope: 'cash',
      from,
      to,
    });
    expect(result.accounts[0]).toMatchObject({ accountId: 'cash', openingBalance: 300 });
  });
});

describe('ledgerReportSlug', () => {
  it('uses all for the all-accounts scope and the account name otherwise', () => {
    expect(ledgerReportSlug(report('all'))).toBe('all');
    expect(ledgerReportSlug(report('cash'))).toBe('cash');
    expect(ledgerReportSlug(report('petty'))).toBe('petty-cash');
  });
});

describe('ledgerReportCsvRows', () => {
  it('lays out the all-accounts report', () => {
    const rows = ledgerReportCsvRows(report());

    expect(rows.slice(0, 6)).toEqual([
      ['Ledger / A/C report', 'All accounts · 01/02/2025 – 28/02/2025'],
      [],
      ['Opening balance', 4_200],
      ['Receipts', 1_100],
      ['Expenses', 150],
      ['Closing balance', 5_150],
    ]);
    expect(rows).toContainEqual(['Account', 'Opening', 'Receipts', 'Expenses', 'Closing']);
    // One row per A/C: Petty Cash is rolled into Cash.
    expect(rows).toContainEqual(['Bank', -1_000, 800, 0, -200]);
    expect(rows).toContainEqual(['Cash', 5_200, 300, 150, 5_350]);
    expect(rows).toContainEqual(['Total', 4_200, 1_100, 150, 5_150]);
    expect(rows).toContainEqual([
      'Date',
      'Description',
      'Account',
      'Type',
      'Receipt',
      'Expense',
      'Balance',
    ]);
    expect(rows).toContainEqual(['2025-02-03', 'Salary', 'Cash', 'Receipt', 300, '', 5_500]);
    expect(rows).toContainEqual(['TOTAL', '', '', '', 300, 150, 5_350]);
  });

  it('omits the overview for a single account', () => {
    const rows = ledgerReportCsvRows(report('cash'));

    expect(rows).not.toContainEqual(['Account', 'Opening', 'Receipts', 'Expenses', 'Closing']);
    expect(rows).toContainEqual(['2025-02-20', 'Tea', 'Petty Cash', 'Expense', '', 50, 5_350]);
    expect(rows).toContainEqual(['TOTAL', '', '', '', 300, 150, 5_350]);
  });
});

describe('buildLedgerSummaryReport (one row per A/C)', () => {
  function summary(scope: 'all' | string = 'all') {
    return buildLedgerSummaryReport({ entries, openingRows, accounts, scope, from, to });
  }

  it('puts the receipts and expenses of each A/C on a single row', () => {
    const result = summary();

    expect(result.title).toBe('Ledger / A/C summary report');
    expect(result.subtitle).toBe('All accounts · 01/02/2025 – 28/02/2025');
    expect(result.accounts).toEqual([
      {
        accountId: 'bank',
        account: 'Bank',
        transactions: 1,
        openingBalance: -1_000,
        receipts: 800,
        expenses: 0,
        closingBalance: -200,
      },
      // Cash + its sub-account Petty Cash on one row.
      {
        accountId: 'cash',
        account: 'Cash',
        transactions: 3,
        openingBalance: 5_200,
        receipts: 300,
        expenses: 150,
        closingBalance: 5_350,
      },
    ]);
    expect(result.totals).toEqual({
      transactions: 4,
      openingBalance: 4_200,
      receipts: 1_100,
      expenses: 150,
      closingBalance: 5_150,
    });
  });

  it('rolls sub-accounts into one row for a single account', () => {
    const result = summary('cash');
    expect(result.accounts).toEqual([
      {
        accountId: 'cash',
        account: 'Cash',
        transactions: 3,
        openingBalance: 5_200,
        receipts: 300,
        expenses: 150,
        closingBalance: 5_350,
      },
    ]);
    expect(result.totals).toEqual({
      transactions: 3,
      openingBalance: 5_200,
      receipts: 300,
      expenses: 150,
      closingBalance: 5_350,
    });
  });

  it('matches the detailed report figures', () => {
    const detailed = report('all');
    const result = summary();
    expect(result.totals.openingBalance).toBe(detailed.totals.openingBalance);
    expect(result.totals.receipts).toBe(detailed.totals.receipts);
    expect(result.totals.expenses).toBe(detailed.totals.expenses);
    expect(result.totals.closingBalance).toBe(detailed.totals.closingBalance);
    expect(result.accounts.map((row) => row.account)).toEqual(
      detailed.accounts.map((section) => section.account),
    );
  });

  it('shares the filename slug helper with the detailed report', () => {
    expect(ledgerReportSlug(summary('all'))).toBe('all');
    expect(ledgerReportSlug(summary('petty'))).toBe('petty-cash');
  });
});

describe('ledgerSummaryCsvRows', () => {
  it('lays out the one-row-per-A/C table with a Total row', () => {
    const rows = ledgerSummaryCsvRows(
      buildLedgerSummaryReport({ entries, openingRows, accounts, scope: 'all', from, to }),
    );

    expect(rows).toEqual([
      ['Ledger / A/C summary report', 'All accounts · 01/02/2025 – 28/02/2025'],
      [],
      ['Account', 'Transactions', 'Opening', 'Receipts', 'Expenses', 'Closing'],
      ['Bank', 1, -1_000, 800, 0, -200],
      ['Cash', 3, 5_200, 300, 150, 5_350],
      ['Total', 4, 4_200, 1_100, 150, 5_150],
    ]);
  });
});

describe('A/C exports using the dashboard opening', () => {
  const inputs = { accounts, from, to, entries, openingRows, yearOpening: 350 };
  it('shows one annual opening and leaves every account statement independent', () => {
    const detail = buildLedgerReport(inputs);
    const summary = buildLedgerSummaryReport(inputs);
    expect(detail.totals).toEqual({
      openingBalance: 350, receipts: 1100, expenses: 150, closingBalance: 1300,
    });
    expect(summary.totals).toEqual({ ...detail.totals, transactions: 4 });
    expect(detail.accounts.every(a => a.openingBalance === 0)).toBe(true);
    expect(ledgerReportCsvRows(detail)).toContainEqual(['Annual opening balance', 350, 0, 0, 350]);
    expect(ledgerSummaryCsvRows(summary)).toContainEqual(['Annual opening balance', 0, 350, 0, 0, 350]);
  });

  it('keeps single accounts and zero-opening years independent of prior entries', () => {
    const single = buildLedgerReport({ ...inputs, scope: 'cash' });
    expect(single.totals.openingBalance).toBe(0);
    expect(single.totals.closingBalance).toBe(150);
    expect(buildLedgerSummaryReport({ ...inputs, yearOpening: 0 }).totals.closingBalance).toBe(950);
  });
});
