import type { Account } from '@/types';

/**
 * Port of `cash_book/import/spreadsheet_import_models.dart`.
 *
 * `columnMapping` mirrors `ImportColumnMapping`; drafts are `ImportEntryDraft`.
 */

export type ImportIssueSeverity = 'warning' | 'error';

export interface ImportIssue {
  message: string;
  severity: ImportIssueSeverity;
  field?: string;
}

/** A cell holding a formula whose cached result was not saved (SheetJS: `f` without `v`). */
export interface SpreadsheetFormulaWithoutValue {
  formula: string;
}

export type SpreadsheetCell = string | number | boolean | Date | null | SpreadsheetFormulaWithoutValue;

export interface SpreadsheetTable {
  name: string;
  rows: SpreadsheetCell[][];
}

export interface ImportColumnMapping {
  headerRow: number;
  date?: number;
  description?: number;
  account?: number;
  receipt?: number;
  expense?: number;
  type?: number;
  amount?: number;
}

export interface ImportEntryDraft {
  sourceSheet: string;
  sourceRow: number;
  date: Date | null;
  description: string;
  accountName: string;
  accountId: string | null;
  receipt: number | null;
  expense: number | null;
  selected: boolean;
  hasFormulaWithoutValue: boolean;
  duplicateDefaultApplied: boolean;
  issues: ImportIssue[];
}

export interface SpreadsheetImportResult {
  imported: number;
  /** Drafts that failed to insert, keyed by their source row. */
  failedRows: { sourceRow: number; message: string }[];
}

/** `isComplete` — date + account + (receipt|expense OR type+amount). */
export function isMappingComplete(mapping: ImportColumnMapping): boolean {
  const hasSplitAmounts = mapping.receipt != null || mapping.expense != null;
  const hasTypedAmount = mapping.type != null && mapping.amount != null;
  return mapping.date != null && mapping.account != null && (hasSplitAmounts || hasTypedAmount);
}

/** `type` derives from receipt/expense: receipt > 0 → debit, expense > 0 → credit. */
export function draftType(draft: ImportEntryDraft): 'debit' | 'credit' | null {
  const receipt = draft.receipt;
  const expense = draft.expense;
  if (receipt != null && receipt > 0 && (expense == null || expense === 0)) return 'debit';
  if (expense != null && expense > 0 && (receipt == null || receipt === 0)) return 'credit';
  return null;
}

/** `amount` follows `type`. */
export function draftAmount(draft: ImportEntryDraft): number | null {
  const type = draftType(draft);
  if (type === 'debit') return draft.receipt;
  if (type === 'credit') return draft.expense;
  return null;
}

export function draftHasErrors(draft: ImportEntryDraft): boolean {
  return draft.issues.some((issue) => issue.severity === 'error');
}

export function draftHasWarnings(draft: ImportEntryDraft): boolean {
  return draft.issues.some((issue) => issue.severity === 'warning');
}

export function draftAccountDisplayName(draft: ImportEntryDraft): string | null {
  return draft.accountName.trim().length === 0 ? null : draft.accountName;
}

export function findAccountById(accounts: readonly Account[], id: string | null): Account | null {
  if (!id) return null;
  return accounts.find((account) => account.id === id) ?? null;
}
