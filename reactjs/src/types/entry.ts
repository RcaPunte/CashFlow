/** `entries` rows. `debit` = receipt (money in), `credit` = expense (money out). */
export type EntryType = 'debit' | 'credit';

export interface Entry {
  id: string;
  /** `'YYYY-MM-DD'` — the DB column is `date`, not `timestamptz`. */
  date: string;
  amount: number;
  type: EntryType;
  category?: string | null;
  description?: string | null;
  account_id: string;
  /** Present in the DB but unused by the client (project_docs.md §3.3.1 #4). */
  sub_account_id?: string | null;
  /** → `calendar_years.id`, unused by the client (project_docs.md §3.3.1 #7). */
  year_id?: string | null;
  user_id?: string;
  created_at?: string;
  /** Joined for display via `select('*, accounts(name)')`. */
  accounts?: { name?: string | null } | null;
}

/** Payload accepted by `createEntry` / `updateEntry`. */
export interface EntryInput {
  date: string; // 'YYYY-MM-DD'
  amount: number;
  type: EntryType;
  description?: string | null;
  account_id: string;
}

export type SortOption =
  | 'date_asc'
  | 'date_desc'
  | 'amount_asc'
  | 'amount_desc'
  | 'desc_asc'
  | 'desc_desc';

/** `cash_book_filter.dart` port. `type: 'all'` disables the type filter. */
export interface CashbookFilter {
  sort: SortOption;
  type: EntryType | 'all';
  search: string;
  fromDate: Date | null;
  toDate: Date | null;
}
