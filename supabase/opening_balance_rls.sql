-- =============================================================================
-- CashFlow — opening_balances: enable the write path (Feature A)
-- =============================================================================
-- Context (project_docs.md §5.1, §3.3.1 #9, §10 #17):
--   * `opening_balances` is READ-ONLY in the Flutter app. There is no insert /
--     update / upsert anywhere in `lib/`; rows are seeded directly in the DB.
--   * The read query is `select('amount').eq('year', year).maybeSingle()` with
--     NO `user_id` filter, so correctness depends entirely on RLS.
--   * There is no unique index on `(user_id, year)`.
--
-- The React port adds a real editor (Dashboard → "Opening balance"), which needs
-- SELECT + INSERT + UPDATE grants through RLS plus a unique key on
-- `(user_id, year)` so a year can never accumulate duplicate rows.
--
-- Safe to re-run (idempotent). Run in the Supabase SQL editor.
-- =============================================================================

begin;

-- 1. RLS must be ON — the browser client uses the anon key.
alter table public.opening_balances enable row level security;

-- 2. Collapse pre-existing duplicates so the unique index can be created.
--    Keeps the most recently created row per (user_id, year).
delete from public.opening_balances ob
using public.opening_balances dup
where ob.user_id = dup.user_id
  and ob.year is not distinct from dup.year
  and (ob.created_at, ob.id) < (dup.created_at, dup.id);

-- 3. One row per (user_id, year). (Postgres allows multiple NULL user_id / year
--    combinations, so legacy seeded rows without a user are unaffected.)
create unique index if not exists opening_balances_user_id_year_key
  on public.opening_balances (user_id, year);

-- 4. Policies — every row is owned by the authenticated user.
drop policy if exists "opening_balances_select_own" on public.opening_balances;
create policy "opening_balances_select_own"
  on public.opening_balances
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "opening_balances_insert_own" on public.opening_balances;
create policy "opening_balances_insert_own"
  on public.opening_balances
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "opening_balances_update_own" on public.opening_balances;
create policy "opening_balances_update_own"
  on public.opening_balances
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "opening_balances_delete_own" on public.opening_balances;
create policy "opening_balances_delete_own"
  on public.opening_balances
  for delete
  to authenticated
  using (auth.uid() = user_id);

commit;

-- =============================================================================
-- Verification (run separately)
-- =============================================================================
-- select policyname, cmd, qual, with_check
--   from pg_policies
--  where schemaname = 'public' and tablename = 'opening_balances'
--  order by cmd;
--
-- select indexname, indexdef
--   from pg_indexes
--  where schemaname = 'public' and tablename = 'opening_balances';

-- =============================================================================
-- Related tables the workflow depends on (verify they already exist)
-- =============================================================================
-- The budget approval workflow (Feature B) needs these on `budget_approvals`:
--   * SELECT policy scoped to the owning budget   (audit trail read)
--   * INSERT policy scoped to the owning budget   (submit / approve / reject / revise)
-- `budgets` needs UPDATE (status, approved_by, approved_at) and `budget_items`
-- needs SELECT/INSERT/UPDATE/DELETE. `profiles` needs INSERT so the first-login
-- bootstrap row can be created. All of these are expected to already be in place
-- (see notes.txt "BUDGET MODULE" DDL/RLS drafts); uncomment to create the
-- `budget_approvals` pair if they are missing.
-- -----------------------------------------------------------------------------
-- drop policy if exists "budget_approvals_select_own" on public.budget_approvals;
-- create policy "budget_approvals_select_own"
--   on public.budget_approvals
--   for select
--   to authenticated
--   using (
--     exists (
--       select 1 from public.budgets b
--        where b.id = budget_approvals.budget_id
--          and b.user_id = auth.uid()
--     )
--   );
--
-- drop policy if exists "budget_approvals_insert_own" on public.budget_approvals;
-- create policy "budget_approvals_insert_own"
--   on public.budget_approvals
--   for insert
--   to authenticated
--   with check (
--     user_id = auth.uid()
--     and exists (
--       select 1 from public.budgets b
--        where b.id = budget_approvals.budget_id
--          and b.user_id = auth.uid()
--     )
--   );
