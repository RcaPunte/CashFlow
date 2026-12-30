/** `accounts.limit_period` CHECK constraint (project_docs.md §3.3.1 #6). */
export type LimitPeriod = 'monthly' | 'yearly' | 'weekly';

/**
 * `accounts.account_type` is a free-text column defaulting to `'custom'`.
 * `account_add_screen.dart` offers Custom / Cash / Bank.
 */
export type AccountType = 'custom' | 'cash' | 'bank';

export interface Account {
  id: string;
  name: string;
  description?: string | null;
  account_type: AccountType;
  limit_amount?: number | null; // CHECK (limit_amount >= 0)
  limit_period?: LimitPeriod | null; // DB default 'monthly'
  /** self-FK → `accounts.id`. NOT `parent_id` (project_docs.md §3.3.1 #1). */
  parent_account_id?: string | null;
  /** `numeric` in the DB — compared numerically. */
  year?: number | null;
  /** → `calendar_years.id`, unused by the client. */
  year_id?: string | null;
  /** NOT NULL — always send it on insert (project_docs.md §3.3.1 #10). */
  user_id: string;
  created_at?: string;
}

export interface AccountInput {
  name: string;
  description?: string | null;
  account_type: AccountType;
  limit_amount?: number | null;
  limit_period?: LimitPeriod | null;
  parent_account_id?: string | null;
  year: number;
}

/** Tree nodes produced by `buildAccountTree`. */
export interface AccountNode {
  account: Account;
  children: AccountNode[];
  depth: number;
}

/** `{ in, out }` entry totals per account (`account_total_provider.dart`). */
export interface AccountTotals {
  in: number;
  out: number;
}
