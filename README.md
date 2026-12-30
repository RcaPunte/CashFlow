# CashFlow — React web app

CashFlow uses React, TypeScript, Vite and Supabase. The web app runs from the repository root.
Firebase Functions has its own package in [functions/](functions/).

See [the migration guide](project_docs.md) for historical context and database mappings.

---

## Quick start

```bash
npm ci
cp -n .env.example .env     # fill in your Supabase values on first setup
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

TanStack Query manages server data. Zustand stores the selected year and local filters.
The Accounts and Ledger pages share paginated transaction queries and use the selected
calendar year by default. Both pages offer summary and detailed reports in PDF, Excel and CSV.

## Opening balance editor

Use **Opening balance** on the dashboard to edit the selected year's balance.
The app reads the existing row before updating or inserting a balance.

Run the migration first:

```
supabase/opening_balance_rls.sql   (idempotent)
```

It enables RLS, adds `opening_balances_select_own` / `_insert_own` / `_update_own` /
`_delete_own`, collapses any duplicate `(user_id, year)` rows and creates the
unique index `opening_balances_user_id_year_key`.

## Budget approvals

The workflow is defined in `src/features/budget/status.ts`.

```
draft ──submit──▶ submitted ──approve──▶ approved ──revise──▶ draft
                     │
                     └──reject──▶ rejected ──revise──▶ draft
```

Each transition (Budget detail page) writes `budgets.status` (+ `approved_by` /
`approved_at` for approvals, cleared on revise) and appends a row to
`budget_approvals` for the audit trail, shown as an **Approval history** timeline.
If the audit insert fails, the client attempts to restore the previous status.

## Deployment (Firebase Hosting)

Build and deploy from the repository root. Firebase Hosting serves `dist/` and
rewrites client-side routes to `/index.html`. The browser signs in through Supabase.

```bash
npm run build
firebase deploy --only hosting
```

### Post-deploy smoke test

1. `/login` renders the app (not the old cloud function).
2. Sign in with a real account, then hard-refresh `/budget` — the session persists.
3. Confirm RLS: a second account must not see the first account's rows.
4. Save an opening balance and run one approval transition.
