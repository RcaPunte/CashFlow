import { requireUserId } from '@/lib/supabase';
import { toDateOnly } from '@/lib/date';
import { fetchEntriesBetween, insertEntriesBatch } from '@/features/cashbook/api';
import { signatureForExisting } from './parse';
import {
  draftAmount,
  draftHasErrors,
  draftType,
  type ImportEntryDraft,
  type SpreadsheetImportResult,
} from './types';

export const IMPORT_BATCH_SIZE = 100;

function chunk<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    batches.push(items.slice(index, index + size));
  }
  return batches;
}

/**
 * Port of `spreadsheet_import_repository.dart`.
 *
 * Rows are sent in batches of 100 (E16) and per-batch failures are recorded in
 * `failedRows` rather than aborting the loop — the partial-failure contract from
 * project_docs.md §3.5.6 #6 / §4.6.
 */
export async function importDrafts(
  drafts: readonly ImportEntryDraft[],
): Promise<SpreadsheetImportResult> {
  const userId = await requireUserId();
  const selected = drafts.filter((draft) => draft.selected && !draftHasErrors(draft));

  const failedRows: SpreadsheetImportResult['failedRows'] = [];
  let imported = 0;

  for (const batch of chunk(selected, IMPORT_BATCH_SIZE)) {
    const rows = batch.map((draft) => ({
      date: toDateOnly(draft.date as Date),
      amount: draftAmount(draft) as number,
      type: draftType(draft) as 'debit' | 'credit',
      description: draft.description,
      account_id: draft.accountId as string,
    }));

    try {
      imported += await insertEntriesBatch(rows, userId);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      for (const draft of batch) {
        failedRows.push({ sourceRow: draft.sourceRow, message });
      }
    }
  }

  return { imported, failedRows };
}

/** Signatures of the user's entries in `[from, to)` — used to flag duplicates. */
export async function fetchExistingSignatures(from: Date, to: Date): Promise<Set<string>> {
  const userId = await requireUserId();
  const rows = await fetchEntriesBetween(from, to, userId);
  return new Set(
    rows.map((row) =>
      signatureForExisting({
        date: row.date,
        account_id: row.account_id,
        type: row.type,
        amount: Number(row.amount),
        description: row.description,
      }),
    ),
  );
}

export { chunk };
