import { parse as parseDateFns, isValid } from 'date-fns';
import type { Account } from '@/types';
import {
  draftAmount,
  draftHasErrors,
  draftType,
  findAccountById,
  isMappingComplete,
  type ImportColumnMapping,
  type ImportEntryDraft,
  type ImportIssue,
  type SpreadsheetCell,
  type SpreadsheetFormulaWithoutValue,
  type SpreadsheetTable,
} from './types';

/**
 * Port of `cash_book/import/spreadsheet_import_parser.dart`.
 *
 * `normalizeImportText` = trim → lowercase → strip every non-alphanumeric.
 */
export function normalizeImportText(value: unknown): string {
  return `${value ?? ''}`
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

export const HEADER_ALIASES: Record<keyof Omit<ImportColumnMapping, 'headerRow'>, Set<string>> = {
  date: new Set(['date', 'transactiondate', 'entrydate', 'dt']),
  description: new Set(['description', 'details', 'narration', 'particulars', 'remarks', 'memo']),
  account: new Set(['acledger', 'accountledger', 'account', 'ledger', 'ac', 'accountname']),
  receipt: new Set(['receipt', 'receipts', 'debit', 'income', 'moneyin']),
  expense: new Set(['expense', 'expenses', 'credit', 'payment', 'moneyout']),
  type: new Set(['type', 'transactiontype', 'entrytype']),
  amount: new Set(['amount', 'value', 'total']),
};

const RECEIPT_TYPES = new Set(['receipt', 'debit', 'income', 'moneyin', 'in']);
const EXPENSE_TYPES = new Set(['expense', 'credit', 'payment', 'moneyout', 'out']);

export function isFormulaWithoutValue(value: unknown): value is SpreadsheetFormulaWithoutValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'formula' in (value as Record<string, unknown>) &&
    typeof (value as SpreadsheetFormulaWithoutValue).formula === 'string'
  );
}

function plainText(value: unknown): string {
  if (value === null || value === undefined || isFormulaWithoutValue(value)) return '';
  return `${value}`.trim();
}

function cell(row: readonly SpreadsheetCell[], index: number | undefined): SpreadsheetCell {
  if (index == null || index < 0 || index >= row.length) return null;
  return row[index];
}

function isBlankRow(row: readonly SpreadsheetCell[]): boolean {
  return row.every((value) => value === null || `${value}`.trim().length === 0);
}

/** `suggestMapping` — scans the first 20 rows and scores each candidate header row. */
export function suggestMapping(table: SpreadsheetTable): ImportColumnMapping | null {
  let best: ImportColumnMapping | null = null;
  let bestScore = -1;
  const rowCount = Math.min(table.rows.length, 20);

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row = table.rows[rowIndex];
    const columns = new Map<keyof Omit<ImportColumnMapping, 'headerRow'>, number>();

    for (let column = 0; column < row.length; column += 1) {
      const header = normalizeImportText(row[column]);
      if (!header) continue;
      for (const [field, aliases] of Object.entries(HEADER_ALIASES) as [
        keyof Omit<ImportColumnMapping, 'headerRow'>,
        Set<string>,
      ][]) {
        if (aliases.has(header) && !columns.has(field)) columns.set(field, column);
      }
    }

    const mapping: ImportColumnMapping = {
      headerRow: rowIndex,
      date: columns.get('date'),
      description: columns.get('description'),
      account: columns.get('account'),
      receipt: columns.get('receipt'),
      expense: columns.get('expense'),
      type: columns.get('type'),
      amount: columns.get('amount'),
    };

    const score = columns.size + (isMappingComplete(mapping) ? 20 : 0);
    if (score > bestScore) {
      best = mapping;
      bestScore = score;
    }
  }

  return best;
}

/** `detectMapping` — only returns a mapping when date + account + an amount path exist. */
export function detectMapping(table: SpreadsheetTable): ImportColumnMapping | null {
  const mapping = suggestMapping(table);
  return mapping && isMappingComplete(mapping) ? mapping : null;
}

const DATE_FORMATS = [
  'd.M.yyyy',
  'd/M/yyyy',
  'd-M-yyyy',
  'yyyy/M/d',
  'd MMM yyyy',
  'd MMMM yyyy',
  'MMM d, yyyy',
  'MMMM d, yyyy',
];

/** Excel serial date → local `Date` (epoch 1899-12-30, mirroring the Dart code). */
function excelSerialToDate(serial: number): Date {
  const base = Date.UTC(1899, 11, 30);
  const shifted = new Date(base + Math.floor(serial) * 86_400_000);
  return new Date(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate());
}

/**
 * `parseDate` — Date | Excel serial | `YYYY-MM-DD` (optionally with a time part) |
 * one of the supported display formats.
 *
 * The leading `YYYY-MM-DD` is read directly out of the string rather than via
 * `new Date(text)`: JS parses date-only strings as **UTC**, which would shift the
 * day in negative-offset timezones (`new Date('2025-03-05').getDate()` → 4 in
 * US Pacific). The Dart original used a local-midnight `DateTime`.
 */
export function parseImportDate(value: unknown): Date | null {
  if (value instanceof Date) return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  if (typeof value === 'number') {
    if (value <= 0 || value > 2_958_465) return null;
    return excelSerialToDate(value);
  }
  if (isFormulaWithoutValue(value)) return null;

  const text = `${value ?? ''}`.trim();
  if (!text || text === 'null') return null;

  const numeric = Number(text);
  if (Number.isFinite(numeric) && numeric > 59 && numeric <= 2_958_465) {
    return excelSerialToDate(numeric);
  }

  const isoMatch = /^(\d{4})-(\d{1,2})-(\d{1,2})([T ].*)?$/.exec(text);
  if (isoMatch) {
    const year = Number(isoMatch[1]);
    const month = Number(isoMatch[2]);
    const day = Number(isoMatch[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return new Date(year, month - 1, day);
  }

  for (const format of DATE_FORMATS) {
    const parsed = parseDateFns(text, format, new Date());
    if (isValid(parsed)) return new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());
  }
  return null;
}

/** `parseAmount` — strips currency symbols, honours the `(1,234)` negative form. */
export function parseImportAmount(value: unknown): number | null {
  if (typeof value === 'number') return value;
  if (isFormulaWithoutValue(value)) return null;

  let text = `${value ?? ''}`.trim();
  if (!text || text === 'null') return null;

  const negative = text.startsWith('(') && text.endsWith(')');
  text = text.replace(/[^0-9.-]/g, '');
  const parsed = Number.parseFloat(text);
  if (!Number.isFinite(parsed)) return null;
  return negative ? -Math.abs(parsed) : parsed;
}

/** `parseTable` — turns the mapped rows into editable drafts. */
export function parseImportTable(
  table: SpreadsheetTable,
  mapping: ImportColumnMapping,
): ImportEntryDraft[] {
  const drafts: ImportEntryDraft[] = [];

  for (let rowIndex = mapping.headerRow + 1; rowIndex < table.rows.length; rowIndex += 1) {
    const row = table.rows[rowIndex];
    if (isBlankRow(row)) continue;

    const dateValue = cell(row, mapping.date);
    const accountValue = cell(row, mapping.account);
    const descriptionValue = cell(row, mapping.description);
    let receiptValue = cell(row, mapping.receipt);
    let expenseValue = cell(row, mapping.expense);
    let formulaMissing = [dateValue, accountValue, receiptValue, expenseValue].some(
      isFormulaWithoutValue,
    );

    // A `type` + `amount` pair overrides the receipt/expense columns.
    if (mapping.type != null && mapping.amount != null) {
      const typeValue = plainText(cell(row, mapping.type));
      const amountValue = cell(row, mapping.amount);
      formulaMissing = formulaMissing || isFormulaWithoutValue(amountValue);

      const normalizedType = normalizeImportText(typeValue);
      if (RECEIPT_TYPES.has(normalizedType)) {
        receiptValue = amountValue;
        expenseValue = null;
      } else if (EXPENSE_TYPES.has(normalizedType)) {
        expenseValue = amountValue;
        receiptValue = null;
      }
    }

    drafts.push({
      sourceSheet: table.name,
      sourceRow: rowIndex + 1,
      date: parseImportDate(dateValue),
      description: plainText(descriptionValue),
      accountName: plainText(accountValue),
      accountId: null,
      receipt: parseImportAmount(receiptValue),
      expense: parseImportAmount(expenseValue),
      selected: true,
      hasFormulaWithoutValue: formulaMissing,
      duplicateDefaultApplied: false,
      issues: [],
    });
  }

  return drafts;
}

/** `signatureForDraft` — `YYYY-MM-DD|accountId|type|amount(2dp)|normalizedDescription`. */
export function signatureForDraft(draft: ImportEntryDraft): string | null {
  const type = draftType(draft);
  const amount = draftAmount(draft);
  if (!draft.date || !draft.accountId || !type || amount == null) return null;

  const date = draft.date;
  const padded =
    `${String(date.getFullYear()).padStart(4, '0')}-` +
    `${String(date.getMonth() + 1).padStart(2, '0')}-` +
    `${String(date.getDate()).padStart(2, '0')}`;

  return `${padded}|${draft.accountId}|${type}|${amount.toFixed(2)}|${normalizeImportText(
    draft.description,
  )}`;
}

/** `signatureForExisting` — the same shape, built from an `entries` row. */
export function signatureForExisting(row: {
  date: string;
  account_id: string;
  type: string;
  amount: number;
  description?: string | null;
}): string {
  const date = new Date(row.date);
  const padded =
    `${String(date.getUTCFullYear()).padStart(4, '0')}-` +
    `${String(date.getUTCMonth() + 1).padStart(2, '0')}-` +
    `${String(date.getUTCDate()).padStart(2, '0')}`;

  return `${padded}|${row.account_id}|${row.type}|${Number(row.amount).toFixed(2)}|${normalizeImportText(
    row.description ?? '',
  )}`;
}

function pushIssue(draft: ImportEntryDraft, issue: ImportIssue) {
  draft.issues.push(issue);
}

/** `validateDraft` — clears and rebuilds the issue list for one draft. */
function validateDraft(
  draft: ImportEntryDraft,
  accounts: readonly Account[],
  existingSignatures: ReadonlySet<string>,
  seenSignatures: Set<string>,
  mixedYears: boolean,
): void {
  draft.issues.length = 0;

  if (!draft.date) {
    pushIssue(draft, {
      message: 'Date is missing or invalid.',
      severity: 'error',
      field: 'date',
    });
  }

  if (draft.description.trim() === '') {
    pushIssue(draft, {
      message: 'Description is blank.',
      severity: 'warning',
      field: 'description',
    });
  }

  // Resolve the account by id first, then by normalized name + year.
  const selectedAccount = findAccountById(accounts, draft.accountId);
  if (!selectedAccount) {
    draft.accountId = null;
    const normalizedName = normalizeImportText(draft.accountName);
    const matching = accounts.filter(
      (account) =>
        normalizeImportText(account.name) === normalizedName &&
        (!draft.date || Number(account.year) === draft.date.getFullYear()),
    );

    if (matching.length === 1) {
      draft.accountId = matching[0].id;
      draft.accountName = matching[0].name;
    } else {
      pushIssue(draft, {
        message: normalizedName
          ? matching.length === 0
            ? 'No matching account was found.'
            : 'More than one account matches this name.'
          : 'Account is missing.',
        severity: 'error',
        field: 'account',
      });
    }
  } else {
    draft.accountName = selectedAccount.name;
    if (draft.date && Number(selectedAccount.year) !== draft.date.getFullYear()) {
      pushIssue(draft, {
        message: `Account belongs to ${selectedAccount.year}, not ${draft.date.getFullYear()}.`,
        severity: 'warning',
        field: 'account',
      });
    }
  }

  const hasReceipt = draft.receipt != null && draft.receipt !== 0;
  const hasExpense = draft.expense != null && draft.expense !== 0;

  if (hasReceipt && hasExpense) {
    pushIssue(draft, {
      message: 'Enter either a receipt or an expense, not both.',
      severity: 'error',
      field: 'amount',
    });
  } else if (!hasReceipt && !hasExpense) {
    pushIssue(draft, {
      message: 'Receipt or expense amount is required.',
      severity: 'error',
      field: 'amount',
    });
  } else if ((draft.receipt ?? draft.expense ?? 0) <= 0) {
    pushIssue(draft, {
      message: 'Amount must be greater than zero.',
      severity: 'error',
      field: 'amount',
    });
  }

  if (draft.hasFormulaWithoutValue) {
    pushIssue(draft, {
      message: 'A formula has no saved result. Check this row.',
      severity: 'warning',
    });
  }

  if (mixedYears && draft.date) {
    pushIssue(draft, {
      message: 'This file contains entries from multiple years.',
      severity: 'warning',
      field: 'date',
    });
  }

  const signature = signatureForDraft(draft);
  if (
    signature &&
    (seenSignatures.has(signature) || existingSignatures.has(signature))
  ) {
    pushIssue(draft, {
      message: 'This entry may be a duplicate and is skipped by default.',
      severity: 'warning',
    });
    if (!draft.duplicateDefaultApplied) {
      draft.selected = false;
      draft.duplicateDefaultApplied = true;
    }
  }
  if (signature) seenSignatures.add(signature);

  if (draftHasErrors(draft)) draft.selected = false;
}

/** `validateAll` — validates every draft in place (mutates `issues`/`selected`). */
export function validateImportDrafts(
  drafts: readonly ImportEntryDraft[],
  accounts: readonly Account[],
  existingSignatures: ReadonlySet<string> = new Set(),
): void {
  const seen = new Set<string>();
  const years = new Set<number>();
  for (const draft of drafts) {
    if (draft.date) years.add(draft.date.getFullYear());
  }
  const mixedYears = years.size > 1;

  for (const draft of drafts) {
    validateDraft(draft, accounts, existingSignatures, seen, mixedYears);
  }
}



