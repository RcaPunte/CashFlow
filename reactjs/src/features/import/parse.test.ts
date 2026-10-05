import { describe, expect, it } from 'vitest';
import {
  detectMapping,
  normalizeImportText,
  parseImportAmount,
  parseImportDate,
  parseImportTable,
  signatureForDraft,
  signatureForExisting,
  suggestMapping,
  validateImportDrafts,
} from './parse';
import type { ImportEntryDraft, SpreadsheetCell, SpreadsheetTable } from './types';
import type { Account } from '@/types';

/** Port of the relevant cases from `test/spreadsheet_import_test.dart` (§8). */
const table = (rows: SpreadsheetCell[][], name = 'Sheet1'): SpreadsheetTable => ({ name, rows });

const account = (id: string, name: string, year = 2025): Account => ({
  id,
  name,
  account_type: 'custom',
  year,
  user_id: 'user-1',
});

describe('normalizeImportText', () => {
  it('trims, lowercases and strips non-alphanumerics', () => {
    expect(normalizeImportText('  A/C Ledger!  ')).toBe('acledger');
    expect(normalizeImportText('Money In')).toBe('moneyin');
    expect(normalizeImportText(null)).toBe('');
  });
});

describe('parseImportDate', () => {
  it('accepts ISO, dd/MM/yyyy, text months and Excel serial values', () => {
    expect(parseImportDate('2025-03-05')).toEqual(new Date(2025, 2, 5));
    expect(parseImportDate('5/3/2025')).toEqual(new Date(2025, 2, 5));
    expect(parseImportDate('5 Mar 2025')).toEqual(new Date(2025, 2, 5));
    // A full timestamp keeps only its date part (matching DateTime.tryParse).
    expect(parseImportDate('2025-03-05T22:15:00Z')).toEqual(new Date(2025, 2, 5));
    // 2025-03-05 as an Excel serial (days since 1899-12-30).
    expect(parseImportDate(45721)).toEqual(new Date(2025, 2, 5));
  });

  it('never shifts the day for date-only strings (no UTC parsing)', () => {
    const parsed = parseImportDate('2025-03-05');
    expect(parsed?.getDate()).toBe(5);
    expect(parsed?.getMonth()).toBe(2);
    expect(parsed?.getFullYear()).toBe(2025);
  });

  it('returns null for unusable values', () => {
    expect(parseImportDate('')).toBeNull();
    expect(parseImportDate('null')).toBeNull();
    expect(parseImportDate('not a date')).toBeNull();
    expect(parseImportDate({ formula: 'A1+B1' })).toBeNull();
  });
});

describe('parseImportAmount', () => {
  it('parses numbers and currency text', () => {
    expect(parseImportAmount(1234.56)).toBe(1234.56);
    expect(parseImportAmount('₹1,234.50')).toBe(1234.5);
    expect(parseImportAmount('5000')).toBe(5000);
  });

  it('treats parenthesised values as negatives', () => {
    expect(parseImportAmount('(1,234)')).toBe(-1234);
  });

  it('returns null for blanks and unsaved formulas', () => {
    expect(parseImportAmount('')).toBeNull();
    expect(parseImportAmount('null')).toBeNull();
    expect(parseImportAmount({ formula: 'SUM(B:B)' })).toBeNull();
  });
});

describe('suggestMapping / detectMapping', () => {
  it('finds a header row with aliases and passes the completeness gate', () => {
    const subject = table([
      ['My ledger export'],
      ['Date', 'Narration', 'A/C Ledger', 'Receipt', 'Expense'],
      ['2025-01-01', 'Cash in', 'Cash', 100, ''],
    ]);

    expect(suggestMapping(subject)?.headerRow).toBe(1);
    const mapping = detectMapping(subject);
    expect(mapping).not.toBeNull();
    expect(mapping).toMatchObject({ date: 0, description: 1, account: 2, receipt: 3, expense: 4 });
  });

  it('accepts a type + amount pair instead of receipt/expense columns', () => {
    const subject = table([
      ['date', 'description', 'account', 'type', 'amount'],
      ['2025-01-01', 'Cash in', 'Cash', 'Receipt', '100'],
    ]);
    expect(detectMapping(subject)).toMatchObject({ type: 3, amount: 4 });
  });

  it('returns null when the account column is missing', () => {
    const subject = table([
      ['date', 'receipt', 'expense'],
      ['2025-01-01', 100, ''],
    ]);
    expect(detectMapping(subject)).toBeNull();
  });
});

describe('parseImportTable', () => {
  it('derives receipt/expense and skips blank rows', () => {
    const subject = table([
      ['date', 'description', 'account', 'receipt', 'expense'],
      ['2025-01-01', 'Cash in', 'Cash', 100, ''],
      ['', '', '', '', ''],
      ['2025-01-02', 'Stationery', 'Cash', '', 50],
    ]);

    const drafts = parseImportTable(subject, detectMapping(subject)!);
    expect(drafts).toHaveLength(2);
    expect(drafts[0]).toMatchObject({ sourceRow: 2, receipt: 100, expense: null });
    expect(drafts[1]).toMatchObject({ sourceRow: 4, receipt: null, expense: 50 });
  });

  it('uses the type column to place the amount', () => {
    const subject = table([
      ['date', 'description', 'account', 'type', 'amount'],
      ['2025-01-01', 'Cash in', 'Cash', 'Money In', '100'],
      ['2025-01-02', 'Paid', 'Cash', 'Money Out', '40'],
    ]);

    const drafts = parseImportTable(subject, detectMapping(subject)!);
    expect(drafts[0]).toMatchObject({ receipt: 100, expense: null });
    expect(drafts[1]).toMatchObject({ receipt: null, expense: 40 });
  });

  it('flags formulas with no cached value', () => {
    const subject = table([
      ['date', 'description', 'account', 'receipt', 'expense'],
      ['2025-01-01', 'Formula', 'Cash', { formula: 'B1+B2' }, ''],
    ]);
    const drafts = parseImportTable(subject, detectMapping(subject)!);
    expect(drafts[0].hasFormulaWithoutValue).toBe(true);
  });
});

describe('validateImportDrafts', () => {
  const accounts = [account('cash', 'Cash'), account('bank', 'Bank')];

  function draftFrom(rows: SpreadsheetCell[][]): ImportEntryDraft[] {
    const subject = table([['date', 'description', 'account', 'receipt', 'expense'], ...rows]);
    return parseImportTable(subject, detectMapping(subject)!);
  }

  it('flags a missing date and an unknown account, deselecting the row', () => {
    const drafts = draftFrom([['', 'Mystery', 'Nope', 10, '']]);
    validateImportDrafts(drafts, accounts);

    const messages = drafts[0].issues.map((issue) => issue.message);
    expect(messages).toContain('Date is missing or invalid.');
    expect(messages).toContain('No matching account was found.');
    expect(drafts[0].selected).toBe(false);
  });

  it('resolves the account by normalized name and accepts a clean row', () => {
    const drafts = draftFrom([['2025-01-01', 'Cash in', 'cash', 100, '']]);
    validateImportDrafts(drafts, accounts);

    expect(drafts[0].accountId).toBe('cash');
    expect(drafts[0].accountName).toBe('Cash');
    expect(drafts[0].selected).toBe(true);
    expect(drafts[0].issues).toHaveLength(0);
  });

  it('rejects a row with both a receipt and an expense', () => {
    const drafts = draftFrom([['2025-01-01', 'Both', 'Cash', 100, 100]]);
    validateImportDrafts(drafts, accounts);

    expect(drafts[0].issues.map((i) => i.message)).toContain(
      'Enter either a receipt or an expense, not both.',
    );
    expect(drafts[0].selected).toBe(false);
  });

  it('rejects a row with neither amount', () => {
    const drafts = draftFrom([['2025-01-01', 'Empty', 'Cash', '', '']]);
    validateImportDrafts(drafts, accounts);

    expect(drafts[0].issues.map((i) => i.message)).toContain(
      'Receipt or expense amount is required.',
    );
  });

  it('auto-deselects duplicates found earlier in the same file', () => {
    const drafts = draftFrom([
      ['2025-01-01', 'Cash in', 'Cash', 100, ''],
      ['2025-01-01', 'Cash in', 'Cash', 100, ''],
    ]);
    validateImportDrafts(drafts, accounts);

    expect(drafts[0].selected).toBe(true);
    expect(drafts[1].selected).toBe(false);
    expect(drafts[1].issues.map((i) => i.message)).toContain(
      'This entry may be a duplicate and is skipped by default.',
    );
  });

  it('auto-deselects duplicates that already exist in the database', () => {
    const drafts = draftFrom([['2025-01-01', 'Cash in', 'Cash', 100, '']]);
    const signature = signatureForExisting({
      date: '2025-01-01',
      account_id: 'cash',
      type: 'debit',
      amount: 100,
      description: 'Cash in',
    });

    validateImportDrafts(drafts, accounts, new Set([signature]));
    expect(drafts[0].selected).toBe(false);
  });

  it('warns when the file mixes years', () => {
    const drafts = draftFrom([
      ['2025-01-01', 'A', 'Cash', 100, ''],
      ['2026-01-01', 'B', 'Cash', 200, ''],
    ]);
    validateImportDrafts(drafts, accounts);

    expect(drafts[0].issues.map((i) => i.message)).toContain(
      'This file contains entries from multiple years.',
    );
  });

  it('warns when a resolved account belongs to a different year than the entry', () => {
    const subject = table([
      ['date', 'description', 'account', 'receipt', 'expense'],
      ['2025-01-01', 'A', 'Old', 100, ''],
    ]);
    const drafts = parseImportTable(subject, detectMapping(subject)!);
    // The account was already resolved (e.g. picked by the user), so validation
    // can compare the account's year directly.
    drafts[0].accountId = 'old';

    validateImportDrafts(drafts, [account('old', 'Old', 2024)]);
    expect(drafts[0].issues.map((i) => i.message)).toContain('Account belongs to 2024, not 2025.');
  });
});

describe('signatureForDraft / signatureForExisting', () => {
  it('produce the same signature for the same logical entry', () => {
    const subject = table([
      ['date', 'description', 'account', 'receipt', 'expense'],
      ['2025-01-01', 'Cash  In', 'Cash', 100, ''],
    ]);
    const [draft] = parseImportTable(subject, detectMapping(subject)!);
    draft.accountId = 'cash';

    expect(signatureForDraft(draft)).toBe(
      signatureForExisting({
        date: '2025-01-01',
        account_id: 'cash',
        type: 'debit',
        amount: 100,
        description: 'Cash In',
      }),
    );
  });

  it('returns null when the draft is incomplete', () => {
    const drafts = parseImportTable(
      table([
        ['date', 'description', 'account', 'receipt', 'expense'],
        ['2025-01-01', 'x', 'Cash', 100, ''],
      ]),
      { headerRow: 0, date: 0, description: 1, account: 2, receipt: 3, expense: 4 },
    );
    expect(signatureForDraft(drafts[0])).toBeNull();
  });
});
