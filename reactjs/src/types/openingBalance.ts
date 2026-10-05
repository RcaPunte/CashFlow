/**
 * `opening_balances` — one row per `(user_id, year)`.
 *
 * Read-only in Flutter (project_docs.md §5.1); the React port adds a real editor
 * (see `features/cashbook/OpeningBalanceDialog` + `supabase/opening_balance_rls.sql`).
 */
export interface OpeningBalance {
  id: string;
  user_id?: string | null;
  /** `numeric` in the DB. */
  year?: number | null;
  /** Unused columns kept for schema parity. */
  description?: string | null;
  type?: string | null;
  amount?: number | null;
  created_at: string;
}
