# CashFlow — React web app

Production **React + TypeScript + Vite** port of the Flutter CashFlow client.
Same Supabase project, same schema, same PostgREST + GoTrue surface — plus two
capabilities the Flutter app never had (see *What's new* below).

The authoritative migration spec is [`../project_docs.md`](../project_docs.md).

---

## Quick start

```bash
cd reactjs
npm install
cp .env.example .env        # then fill in your Supabase project values
npm run dev                 # http://localhost:5173
```

| Script | Purpose |
|---|---|
| `npm run dev` | Vite dev server |
| `npm run build` | `tsc --noEmit` + production bundle → `dist/` |
| `npm run preview` | Serve the built bundle locally |
| `npm run typecheck` | Types only |
| `npm test` | Vitest unit suite (pure logic, no network) |
| `npm run test:watch` | Vitest in watch mode |

### Environment

```env
VITE_SUPABASE_URL=https://<project>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

The anon key is safe to ship (RLS enforces access control). **Never** put the
`service_role` key in the client. `.env` is gitignored; `.env.example` is committed.

---

## Architecture

```
src/
├── main.tsx                 # createRoot
├── App.tsx                  # QueryClientProvider → BrowserRouter → AuthProvider → routes
├── lib/                     # supabase client, env, date/format/currency, query keys, download
├── types/                   # DB-shaped interfaces (entry, account, budget, ledger, profile…)
├── stores/                  # zustand: year, financialYear, cashbookFilter, toast
├── hooks/                   # shared hooks (useSelectedYear)
├── components/              # shared UI (PageHeader, states, YearSelector, toaster)
│   └── ui/                  # shadcn/ui primitives
├── routes/                  # ProtectedRoute / GuestOnlyRoute / AppShell / router
├── features/
│   ├── auth/                # LoginPage, SignUpPage, AuthProvider (useAuth)
│   ├── cashbook/            # DashboardPage, EntryListPage, AddEditEntryPage, monthly/, components/
│   ├── ledger/              # LedgerPage, LedgerDetailPage, api, hooks
│   ├── accounts/            # AccountsPage, AccountFormPage, accountTree (pure), api, hooks
│   ├── budget/              # List/Form/Detail, api, hooks, budgetPeriod, budgetItemCalc, status
│   ├── import/              # 3-stage spreadsheet import (readSpreadsheet, parse, importEntries)
│   └── profile/             # ProfilePage, useProfile
└── export/                  # pdf.ts (jsPDF), excel.ts (SheetJS), csv.ts
public/fonts/Roboto.ttf      # Unicode font for PDFs (₹ glyph)
supabase/opening_balance_rls.sql
```

### State & data flow

| Flutter | React |
|---|---|
| `FutureProvider` / `family` | TanStack Query `useQuery` keyed by the global `year` |
| `ref.invalidate(p)` | `queryClient.invalidateQueries({ queryKey })` (helpers in `lib/queryKeys.ts`) |
| `StateProvider` | zustand store (`stores/*`) |
| `StreamProvider` (auth) | `supabase.auth.onAuthStateChange` inside `AuthProvider` |

Aggregations that the Flutter code performed with 3 queries *per month* (36 round
trips per dashboard render) are computed by pure functions in
`features/cashbook/monthlySummary.ts` and `features/accounts/accountTree.ts`, and
unit-tested. The arithmetic is identical to `monthly_summary_provider.dart` and
`account_total_provider.dart`.


---

## What's new relative to the Flutter app

### Feature A — opening-balance editor

`opening_balances` was **read-only** in Flutter (there is no insert/update anywhere
in `lib/`; rows were seeded directly in the DB). The port adds a real editor on the
dashboard (**Opening balance** button).

Because the table has **no unique index on `(user_id, year)`**, the write is a
read-modify-write (`SELECT` → `UPDATE` or `INSERT`) rather than an `upsert`.
Run the migration first:

```
supabase/opening_balance_rls.sql   (idempotent)
```

It enables RLS, adds `opening_balances_select_own` / `_insert_own` / `_update_own` /
`_delete_own`, collapses any duplicate `(user_id, year)` rows and creates the
unique index `opening_balances_user_id_year_key`.

The read query also now filters on `user_id` (the Flutter version filtered only on
`year` and relied entirely on RLS).

### Feature B — full budget approval workflow

`BudgetStatus` and `BudgetApproval` existed in Flutter but **nothing ever wrote
them**: no `budget_approvals` insert, no `budgets.status` transition, no
submit/approve/reject UI.

The port implements the state machine in `features/budget/status.ts`:

```
draft ──submit──▶ submitted ──approve──▶ approved ──revise──▶ draft
                     │
                     └──reject──▶ rejected ──revise──▶ draft
```

Each transition (Budget detail page) writes `budgets.status` (+ `approved_by` /
`approved_at` for approvals, cleared on revise) and appends a row to
`budget_approvals` for the audit trail, shown as an **Approval history** timeline.
If the audit insert fails the status is rolled back, so a status can never advance
without a record. No server-side work is required — both statements are covered by
the tables' existing RLS policies.

---

## Parity notes (things that are easy to get wrong)

* **`parent_account_id`**, never `parent_id` (the Flutter monthly summary read a
  column that does not exist).
* **`profiles.phone_no`**, never `phone`.
* Every `INSERT` resolves the real user id first — the Flutter code wrote
  `currentUser?.id ?? ''`, which raises `invalid input syntax for type uuid: ""`.
* All `entries.date` writes and range bounds go through `toDateOnly()` → `'YYYY-MM-DD'`.
* Sub-accounts are stored in `account_id`; `entries.sub_account_id` stays unused.
* Data-layer errors **throw** (the Flutter repositories swallowed them) so the
  toast layer can surface them.
* No pagination anywhere — a whole year is fetched and filtered/sorted client-side.
* Bulk inserts (budget items, import batches) are single statements, not N+1.
* Dashboard KPIs mirror `_DashboardSummaryCards` exactly: Opening balance, New
  income, Total income (`opening + new income`), Expenses, Net balance.
* `calendar_years`, `accounts.year_id`, `entries.year_id` and `ledger_entries`
  remain unused, exactly as in Flutter.

### Demo credentials

The Flutter login screen pre-filled `admin@rca.com` / `password123`. Those were
**deliberately not carried over**.

---

## Deployment (Firebase Hosting)

`firebase.json` has been repointed for the React app:

* `hosting.public` → `reactjs/dist`
* the `/login → supabaseLogin` function rewrite was **removed** (it shadowed the
  SPA's own `/login` route); only the `** → /index.html` SPA fallback remains
* long-lived caching for `/assets/**` and `/fonts/**`, `no-cache` for `index.html`

```bash
cd reactjs && npm run build
cd .. && firebase deploy --only hosting
```

`functions/index.js` (`supabaseLogin`) is no longer referenced by any rewrite and
can be deleted. Log in directly from the browser with
`supabase.auth.signInWithPassword` — as the Flutter app already does.

### Post-deploy smoke test

1. `/login` renders the app (not the old cloud function).
2. Sign in with a real account, then hard-refresh `/budget` — the session persists.
3. Confirm RLS: a second account must not see the first account's rows.
4. Save an opening balance (Feature A) and run one approval transition (Feature B).
