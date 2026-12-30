import type { EntryType } from './entry';

/** Ledger rows are `entries` joined with `accounts(name)` (project_docs.md §4.3). */
export interface LedgerEntry {
  id: string;
  date: string; // 'YYYY-MM-DD'
  amount: number;
  type: EntryType;
  category?: string | null;
  description?: string | null;
  account_id: string;
  user_id?: string;
  created_at?: string;
  accounts?: { name?: string | null } | null;
}

/**
 * `ledger_entries` table exists in the schema but is unused by the client
 * (project_docs.md §3.3.1 #8). Kept here so the type surface matches the schema.
 */
export interface LedgerEntryRow {
  id: string;
  account_id?: string | null;
  entry_id?: string | null;
  date: string;
  amount: number;
  type?: EntryType | null;
  created_at?: string;
}

export interface LedgerResult {
  openingBalance: number;
  entries: LedgerEntry[];
}

/** Calendar year row — table exists, unused by the client (kept for parity). */
export interface CalendarYear {
  id: string;
  year: number;
  is_locked: boolean;
  created_at?: string;
}
