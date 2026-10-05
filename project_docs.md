# CashFlow — Flutter → React.js Migration & Porting Guide

> **Purpose of this document**
> This is a complete, implementation-ready specification for porting the existing
> **Flutter / Dart** application (`cashledger`, product name **CashFlow**) to a
> **React.js** web application. It describes the current architecture, the target
> architecture, every module, the data models, the Supabase backend contract, and a
> file-by-file mapping so a developer can rebuild the app in React with feature parity.
>
> Read alongside `PROJECT_DOC.md` (functional/business requirements) — this file
> focuses on **technology translation** (Dart → TypeScript/React).

---

## 0. TL;DR — What this app is

CashFlow is a **double-entry bookkeeping app for NGOs, societies and small
organizations**. It has four modules:

| Module | Purpose |
|---|---|
| **Cash Book** | Record daily receipt (debit) / expense (credit) entries; annual dashboard with KPIs and charts |
| **Ledger** | Account-level ledger with opening balances and date-ranged running totals |
| **Accounts** | Hierarchical (parent/child) chart of accounts, scoped per year |
| **Budget** | Multi-type budgets with actual-vs-budget variance. ⚠️ A `BudgetStatus` / `BudgetApproval` **approval workflow is modelled but never implemented** — the client only ever *reads* status (§3.5.5, §4.5) |

Plus: **Supabase Auth** (email/password), **user profiles**, **spreadsheet import**
(CSV/XLSX), and **PDF/Excel/CSV exports**.

**Domain conventions (must be preserved):**

- `type = 'debit'` → money **received** (income / receipt)
- `type = 'credit'` → money **spent** (expense)
- Every entry is `{date, amount, type, description?, account_id, user_id}`
- Balances derive from a per-year manual **opening balance** + accumulated entries.

---

## 1. Current stack (Flutter) → Target stack (React)

### 1.1 Evidence gathered from the repo

| Area | Current implementation |
|---|---|
| Language / SDK | Dart `^3.9.2`, Flutter |
| Platform | Web (`build/web`), iOS, Android, macOS, Linux, Windows |
| UI kit | `CupertinoApp` / `CupertinoPageScaffold` (iOS-style), `fl_chart`, `google_fonts` |
| State management | `flutter_riverpod` / `hooks_riverpod` / `riverpod` v3 (`FutureProvider`, `StateProvider`, `AsyncNotifierProvider`, `Provider`) |
| Routing | `go_router` v17 (redirect guards for auth) |
| Backend | Supabase (`supabase_flutter` v2.10.3) — Postgres + Auth + RLS |
| Charts | `fl_chart`, `bar_chart` |
| PDF | `pdf` + `printing` |
| Excel | `syncfusion_flutter_xlsio`, `excel_plus` |
| CSV | `csv` |
| File picking | `file_picker` |
| Sharing / files | `share_plus`, `path_provider`, `open_filex` |
| ZIP parsing | `archive` + `xml` (for ODS/Numbers import) |
| Dates / numbers | `intl` (`NumberFormat.currency(locale:'en_IN', symbol:'₹')`) |
| IDs | `uuid` |
| Deployment | Firebase Hosting (`build/web`), one Cloud Function `supabaseLogin` |

### 1.2 Recommended target stack

| Concern | Recommended React libraries | Rationale |
|---|---|---|
| Build tool | **Vite** (SPA) — *or* **Next.js** if SSR is desired | SPA matches the current single-page web build; `notes.txt` already hints at `NEXT_PUBLIC_*` vars, so Next.js is a valid alternative |
| Language | **TypeScript** | Replaces Dart's static typing; models become interfaces |
| Routing | **react-router-dom v6** (data router / `createBrowserRouter`) | Closest analog to `go_router` incl. redirect guards |
| Backend SDK | **@supabase/supabase-js v2** | Same backend, official JS client |
| Server-state / caching | **@tanstack/react-query v5** | Direct analog of Riverpod `FutureProvider` (async cache, invalidation, loading/error states) |
| Client/UI-state | **Zustand** (or React Context) | Analog of Riverpod `StateProvider` (`yearProvider`, `cashbookFilterProvider`, ledger year state) |
| Styling | **Tailwind CSS** + a component kit (`shadcn/ui` or **MUI**). Use **lucide-react** for icons | Reproduce iOS/Cupertino look with Tailwind tokens; MUI is closest to a full Cupertino-style kit |
| Forms | **react-hook-form** + **zod** | Replaces `TextEditingController` + manual validation |
| Charts | **Recharts** | Replaces `fl_chart` / `bar_chart` |
| PDF | **@react-pdf/renderer** (declarative, mirrors `pdf` package) *or* `jspdf` + `jspdf-autotable` | Replaces `pdf`/`printing` |
| Excel | **exceljs** (rich) or **SheetJS (`xlsx`)** | Replaces `syncfusion_flutter_xlsio` / `excel_plus` |
| CSV | **papaparse** | Replaces `csv` |
| Spreadsheet import | **SheetJS (`xlsx`)** + **react-dropzone** | Replaces `file_picker` + `archive`/`xml` reader |
| File download/save | **file-saver** | Replaces `share_plus`/`path_provider`/`open_filex` |
| Notifications | **sonner** or **react-hot-toast** | Replaces `CupertinoAlertDialog` transient messages |
| Dates | **date-fns** (or `dayjs`) | Replaces `intl` date formatting |
| Currency | `Intl.NumberFormat('en-IN', {style:'currency', currency:'INR'})` | Native replacement for `NumberFormat.currency(locale:'en_IN', symbol:'₹')` |
| Testing | **Vitest** + **@testing-library/react** + **Playwright** | Replaces `flutter_test` |

### 1.3 Package mapping table (detailed)

| Flutter package | React/JS replacement | Notes |
|---|---|---|
| `flutter_riverpod` / `hooks_riverpod` | `@tanstack/react-query` + `zustand` | FutureProvider → `useQuery`; StateProvider → Zustand store; AsyncNotifierProvider → `useMutation` + `queryClient` |
| `go_router` | `react-router-dom` | Nested routes + `<Navigate>` guards |
| `supabase_flutter` | `@supabase/supabase-js` | Same `.from().select()` API surface |
| `fl_chart`, `bar_chart` | `recharts` | `BarChart` + `LineChart` + composed bars/lines |
| `pdf` | `@react-pdf/renderer` | Declarative document components |
| `printing` | browser `window.print()` / `jspdf` autoprint | For print/preview flows |
| `syncfusion_flutter_xlsio`, `excel_plus` | `exceljs` (xlsx write), `xlsx` (read/write) | Budget/accounts export |
| `csv` | `papaparse` | Cashbook CSV export |
| `file_picker` | `<input type="file">` / `react-dropzone` | Spreadsheet import |
| `share_plus` | `file-saver` (`saveAs`) + `navigator.share` where available | Web download is the common case |
| `path_provider`, `open_filex` | `file-saver`, `URL.createObjectURL` | No filesystem on web |
| `archive`, `xml` | `xlsx` (handles xlsx/ods), `fflate` (zip) | Spreadsheet reader |
| `intl` | `date-fns` + `Intl.*` | |
| `uuid` | `crypto.randomUUID()` / `uuid` npm | IDs; Supabase generates UUIDs server-side anyway |
| `google_fonts` | Google Fonts via `<link>` or `@fontsource` | |
| `cupertino_icons` | `lucide-react` (or `@heroicons/react`) | |

---

## 2. Architecture: current vs target

### 2.1 Current Flutter layering

```
lib/
├── main.dart                 # bootstrap: Supabase.initialize + ProviderScope
├── app/
│   ├── supabase_init.dart    # reads SUPABASE_URL / SUPABASE_ANON_KEY (dart-define)
│   └── router.dart           # go_router + auth redirect guard
├── auth/                     # login/signup screens, AuthService, providers
├── cash_book/                # entries: models, repositories, controllers,
│   │                         #   add/edit screen, list, dashboard, import, exports
│   └── by_month/             # monthly report, summary providers, charts
├── ledger/                   # ledger controller (AsyncNotifier), detail, PDF
├── account/                  # account tree, CRUD screens, totals aggregation
├── budget/                   # budgets, items, approvals, detail, exports
├── opening_balance/          # per-year opening balance provider
├── user_profile/             # profile model/provider/screens
├── export/                   # Excel/PDF/CSV export utilities
└── place.dart                # (legacy/duplicate) monthly report screen
```

Layering pattern (per module): **model → repository → controller/provider → ui**.
UI reads providers (`ref.watch`) and calls repository methods, then invalidates
providers to refresh.

### 2.2 Target React folder structure

```
src/
├── main.tsx                     # createRoot + QueryClientProvider + AuthProvider
├── App.tsx                      # RouterProvider
├── lib/
│   ├── supabase.ts              # createClient(import.meta.env.VITE_SUPABASE_*)
│   ├── queryClient.ts           # TanStack QueryClient
│   ├── format.ts                # ₹ currency + date helpers
│   └── constants.ts             # year list, breakpoints, enums
├── routes/
│   ├── router.tsx               # createBrowserRouter, nested + <ProtectedRoute/>
│   └── ProtectedRoute.tsx       # auth redirect guard
├── stores/
│   ├── yearStore.ts             # Zustand: selected year (was yearProvider)
│   ├── financialYearStore.ts    # was financialYearProvider
│   └── cashbookFilterStore.ts   # was cashbookFilterProvider
├── types/                       # entry.ts, account.ts, budget.ts, ledger.ts, ...
├── features/
│   ├── auth/                    # LoginPage, SignUpPage, useAuth
│   ├── cashbook/               # DashboardPage, EntryListPage, AddEditEntryPage
│   │   ├── components/          #   SummaryCards, AnnualChart, YearSelector
│   │   ├── api.ts               #   Supabase queries (was controllers/repositories)
│   │   ├── hooks.ts             #   useEntries, useAddEntry, ...
│   │   └── monthly/             #   monthly report + summary hooks + charts
│   ├── ledger/                  # LedgerPage, LedgerDetailPage, hooks, api
│   ├── accounts/                # AccountsPage, AccountFormPage, tree, totals
│   ├── budget/                  # BudgetListPage, BudgetDetailPage, BudgetFormPage
│   ├── import/                  # SpreadsheetImportPage + parser utils
│   └── profile/                 # ProfilePage
├── components/                  # shared UI (AppShell/TabBar, Card, Dialog, ...)
├── export/                      # pdf.ts, excel.ts, csv.ts
└── styles/                      # tailwind.css / theme
```

### 2.3 State management migration rules

| Riverpod construct | React equivalent |
|---|---|
| `FutureProvider<T>` | `useQuery({ queryKey, queryFn })` |
| `FutureProvider.family<T, Arg>` | `useQuery({ queryKey: ['x', arg] })` |
| `ref.watch(provider)` | `useQuery(...)` return / `useStore(state => ...)` |
| `ref.invalidate(provider)` | `queryClient.invalidateQueries({ queryKey })` |
| `StateProvider<T>` | `zustand` store slice (`useYearStore`) |
| `AsyncNotifierProvider` (ledger) | `useQuery` + `useMutation` or a dedicated hook with local filters |
| `Provider<T>` (DI) | plain module functions / React context |
| `StreamProvider` (auth state) | `supabase.auth.onAuthStateChange` in `useEffect` + context |
| `AsyncValue.loading/data/error` | `useQuery` `isLoading` / `data` / `error` + `<Skeleton/>` |
| Riverpod auto-dispose | React Query default GC + `gcTime` |

### 2.4 Routing migration (go_router → React Router)

**Important:** the Flutter app uses **two navigation mechanisms at once** — this is
the single biggest thing to know when porting navigation.

1. **`go_router`** is wired in `lib/app/router.dart` but is only actually used for:
   - the **auth redirect guard** (`redirect:` → `/login`, and `/` when signed in),
   - `context.go('/')` after login (`login_screen.dart`),
   - **Accounts** create/edit (`context.push('/accounts/add')`,
     `Navigator.pushNamed('/accounts/edit', arguments: acc)`).
2. **Everything else** navigates imperatively with
   `Navigator.push(context, CupertinoPageRoute(builder: (_) => SomeScreen()))`
   (New Entry, Cashbook list, Reports, Budget add/detail, Ledger detail, Monthly
   report, Import, Sign-up).

The nested `GoRoute`s declared for `entries/*`, `budget/*` and `ledger/*` are
therefore **effectively dead** in the current code — the screens are reached by
`Navigator.push`, not by those paths. In React we **unify everything into
`react-router-dom`**: every `Navigator.push` target becomes a real route, and the
auth guard becomes a layout route.

| go_router path (`router.dart`) | React route | Screen (Flutter file) | How it's reached today |
|---|---|---|---|
| `/login` | `/login` | `LoginScreen` (`auth/ui/login_screen.dart`) | redirect guard |
| `/` | `/` | `DashboardScreen` shell (`home/home_screen.dart`) | `context.go('/')` after login |
| `entries/add` | `/entries/add` | `AddEntryScreen` (`cash_book/ui/cash_book_add_edit_screen.dart`) | **push** (dashboard + list "+") |
| `entries/edit/:id` | `/entries/edit/:id` | `AddEntryScreen` (edit) | **push** (row tap in list) |
| `cashbook` | `/cashbook` | `CashbookScreen` (`cash_book_list_screen.dart`) | **push** (dashboard "Cashbook" card) |
| `accounts/add` | `/accounts/add` | `AccountAddScreen` (`account/ui/account_add_screen.dart`) | `context.push` ✅ |
| `accounts/edit` | `/accounts/edit` | `AccountEditScreen` (`account/ui/account_edit_screen.dart`) | `Navigator.pushNamed` w/ `arguments` ✅ |
| `budget` | `/budget` | `BudgetListScreen` (`budget/ui/budget_list_screen.dart`) | tab (0-level) |
| `budget/add` | `/budget/add` | `BudgetAddEditScreen` | **push** (list "+") |
| `budget/detail/:id` | `/budget/detail/:id` | `BudgetDetailScreen` | **push** (list card tap) |
| `ledger` | `/ledger` | `LedgerScreen` (`ledger/ui/ledger_screen.dart`) | tab (0-level) |
| `ledger/detail/:id` | `/ledger/detail/:id` | `LedgerDetailPage` | **push** (row tap) |
| *(no route)* | `/signup` | `SignUpScreen` | **push** from login (route is unreferenced in `routes:[]`) |
| *(no route)* | `/reports` | `MonthlyLedgerListScreen` (`ledger/ui/monthly_ledger_list_screen.dart`) | **push** (dashboard "Reports" card) |
| *(no route)* | `/reports/:month` | `MonthlyReportScreen` (`cash_book/by_month/ui/monthly_report_screen.dart`) | **push** (report tile tap) |
| *(no route)* | `/import` | `SpreadsheetImportScreen` (`cash_book/import/spreadsheet_import_screen.dart`) | **push** (list action sheet / add screen) |
| — | *none* | **no opening-balance screen exists** — `opening_balances` is read-only (§5.1) | — |
| *(no route)* | `/profile` | user profile screen | profile button |

> The table above replaces the earlier version: `budget/detail/:id` and
> `ledger/detail/:id` keep their **full** paths (not `/budget/:id` / `/ledger/:id`),
> and `/signup` is a **push**, not a route.

Auth guard from `app/router.dart` becomes a `<ProtectedRoute>` wrapper:

```tsx
function ProtectedRoute() {
  const { session, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageSpinner />;
  if (!session) return <Navigate to="/login" state={{ from: location }} replace />;
  return <Outlet />;
}
```

The tab shell (`CupertinoTabScaffold` in `home/home_screen.dart`) becomes a
persistent layout route with a 4-tab bottom nav (Cashbook / Ledger / Accounts /
Budget) that renders `<Outlet/>` — see §2.5 for the full flow maps.

### 2.5 Navigation & screen flows

#### 2.5.1 Mechanism → React mapping

| Flutter idiom | React equivalent |
|---|---|
| `Navigator.push(context, CupertinoPageRoute(builder: (_) => X()))` | `navigate('/x')` or `<Link to="/x">` (pushes a new history entry) |
| `Navigator.push` returning a value (`await Navigator.push<bool>(...)`) | `navigate('/x')` + read result from a store, or `useNavigate()` + `location.state`; or keep it a `<Modal>`/dialog |
| `Navigator.pop(context)` | `navigate(-1)` or `<Link>` back / `<Dialog>` close |
| `Navigator.pushNamed(context, '/accounts/edit', arguments: acc)` | `navigate('/accounts/edit', { state: { account: acc } })` |
| `context.go('/')` | `navigate('/', { replace: true })` |
| `context.push('/accounts/add')` | `navigate('/accounts/add')` |
| `CupertinoPageRoute` (iOS slide + swipe-back) | browser back/forward (history) — standard web nav |
| Declarative `redirect:` (auth) | `<Navigate>` inside a `<ProtectedRoute>` layout route |
| `CupertinoTabScaffold` | layout route + bottom `<nav>`/tab bar rendering `<Outlet/>` |
| `showCupertinoDialog` / `CupertinoAlertDialog` | controlled `<Dialog>` component (shadcn) + `useState` |
| `showCupertinoModalPopup` / `CupertinoActionSheet` | `<DropdownMenu>` / `<Sheet>` / dialog |
| `ref.invalidate(provider)` after pop | `queryClient.invalidateQueries(...)` on success / route change |

**Rule of thumb for the port:** because the Flutter app reaches almost every screen
imperatively, do **not** try to replicate `go_router`'s nested tree. Give each
screen a flat, real route (table in §2.4) and use `navigate()`/`<Link>`. The only
"layout routes" are `ProtectedRoute` (auth) and `AppShell` (the 4 tabs).

#### 2.5.2 Auth flow (state machine)

`lib/app/router.dart` `redirect` + `auth/controller/auth_*`:

```
                launch
                  │
        session? ─┴─ no ──────────────► /login
                  │                        │  Login OK → context.go('/')
                 yes                       │  "Create Account" → push SignUpScreen
                  │                        │        Signup OK → "check email" dialog
                  ▼                        ▼        (stays; user returns to login)
        visiting /login or /signup?
             │yes            │no
             ▼               ▼
      redirect to '/'    current route
```

Notes:
- The redirect only intercepts `/login` and `/signup`; any other path while signed
  out goes to `/login`.
- After login the Flutter code explicitly calls `context.go('/')` (it does **not**
  rely solely on the redirect).
- Logout lives in the **user-profile button in the Cashbook nav bar**
  (`user_profile/ui/widget/user_profile_button.dart`) → `signOut()` → session null
  → redirect to `/login`.

```tsx
// routes: /login and /signup sit OUTSIDE <ProtectedRoute>; everything else inside
<Routes>
  <Route path="/login"  element={<LoginPage />} />
  <Route path="/signup" element={<SignUpPage />} />
  <Route element={<ProtectedRoute />}>
    <Route element={<AppShell />}>
      <Route index element={<DashboardPage />} />
      <Route path="cashbook" element={<EntryListPage />} />
      <Route path="entries/add" element={<AddEditEntryPage />} />
      <Route path="entries/edit/:id" element={<AddEditEntryPage />} />
      <Route path="accounts" element={<AccountsPage />} />
      <Route path="accounts/add" element={<AccountFormPage />} />
      <Route path="accounts/edit" element={<AccountFormPage />} />
      <Route path="ledger" element={<LedgerPage />} />
      <Route path="ledger/detail/:id" element={<LedgerDetailPage />} />
      <Route path="budget" element={<BudgetListPage />} />
      <Route path="budget/add" element={<BudgetFormPage />} />
      <Route path="budget/detail/:id" element={<BudgetDetailPage />} />
      <Route path="reports" element={<MonthlyReportListPage />} />
      <Route path="reports/:month" element={<MonthlyReportPage />} />
      <Route path="import" element={<SpreadsheetImportPage />} />
      <Route path="profile" element={<ProfilePage />} />
    </Route>
  </Route>
  <Route path="*" element={<Navigate to="/" replace />} />
</Routes>
```

#### 2.5.3 Main shell (post-login)

`home/home_screen.dart` — `CupertinoTabScaffold` with **4 tabs** (order matters):

| Index | Tab label | Flutter component | React route/page |
|---|---|---|---|
| 0 | **Cashbook** | `CashbookDashboard` (`cash_book_dashboard.dart`) | `/` → `DashboardPage` |
| 1 | **Ledger** | `LedgerScreen` (`ledger_screen.dart`) | `/ledger` → `LedgerPage` |
| 2 | **Accounts** | `AccountsPage` (`account/ui/main_ac_page.dart`) | `/accounts` → `AccountsPage` |
| 3 | **Budget** | `BudgetListScreen` (`budget_list_screen.dart`) | `/budget` → `BudgetListPage` |

In React, `AppShell` renders the tab bar with `<Link>`s to `/`, `/ledger`,
`/accounts`, `/budget` and an `<Outlet/>` for the active tab. The tab bar stays
mounted across those four routes (persistent layout route).

#### 2.5.4 Per-module screen-transition maps

`──▶` = navigation/push, `◀──` = pop/back.

**Cashbook**
```
Cashbook tab (/)
 ├─ card "New Entry"  ──▶ /entries/add                 (cash_book_dashboard.dart:245)
 ├─ card "Cashbook"   ──▶ /cashbook                    (cash_book_dashboard.dart:262)
 ├─ card "Reports"    ──▶ /reports  (MonthlyLedgerListScreen)  (cash_book_dashboard.dart:279)
 └─ nav-bar profile button ──▶ profile + logout

/entries/add (AddEditEntryPage)   cash_book_add_edit_screen.dart
 ├─ Save  ──▶ confirm dialog ──▶ pop ◀── + invalidate entries queries
 ├─ "Import" ──▶ /import ──▶ on success: pop + refresh   (line 336)
 └─ (edit mode) prefill from entry; delete → confirm → pop

/cashbook (EntryListPage)   cash_book_list_screen.dart
 ├─ footer toolbar "+"      ──▶ /entries/add            (line 120)
 ├─ tray icon ──▶ action sheet
 │      ├─ "Import Spreadsheet" ──▶ /import             (line 56)
 │      └─ "Refresh Cash Book"  ──▶ invalidate entries  (line 61)
 ├─ tap row ──▶ /entries/edit/:id                       (line 293)
 └─ YearSelector (nav bar) → changes global year (refetch)

/reports (MonthlyReportListPage)   monthly_ledger_list_screen.dart
 └─ tap month tile ──▶ /reports/:month (MonthlyReportScreen)   (line 218)

/reports/:month  → month summary + bar chart + PDF/Excel export
```

**Accounts**
```
Accounts tab (/accounts)   account/ui/main_ac_page.dart → account_list_screen.dart
 ├─ nav-bar "+" ──▶ context.push('/accounts/add')      (account_list_screen.dart:72)
 ├─ tap account row ──▶ Navigator.pushNamed('/accounts/edit', arguments: acc)
 │                                                     (account_list_screen.dart:257)
 └─ AccountsPage also hosts the tree (ac_tree.dart):
        tap node ──▶ context.push('/accounts/edit', extra: account)   (ac_tree.dart:101)
```

> Note the **Accounts** module is the one place that truly uses `go_router`
> (`context.push` / `pushNamed`). In React it is `navigate('/accounts/add')` and
> `navigate('/accounts/edit', { state: { account } })` — the account object is
> passed through router `state` (mirrors `state.extra` / `arguments`).

**Ledger**
```
Ledger tab (/ledger)   ledger/ui/ledger_screen.dart
 ├─ account dropdown (accountListProvider: roots + "All Accounts")
 ├─ from/to date range (default = current month)
 ├─ view mode: grouped | flat;  sort: newest | oldest
 └─ tap row (ledger_row.dart:43) ──▶ /ledger/detail/:id (LedgerDetailPage)
                                       ledger/ui/ledger_details_page.dart
```

**Budget**
```
Budget tab (/budget)   budget/ui/budget_list_screen.dart
 ├─ nav-bar "+" ──▶ push /budget/add (BudgetAddEditScreen)  (budget_list_screen.dart:30)
 └─ tap budget card ──▶ push /budget/detail/:id             (budget_list_screen.dart:193)

/budget/detail/:id   budget/ui/budget_detail_screen.dart
 ├─ edit budget item      ──▶ inline dialog / form (onEditBudgetItem, line 895)
 ├─ edit opening balance  ──▶ inline dialog (onEditOpeningBalance, line 1122)
 ├─ action sheet (line 335) ──▶ Edit · Export PDF · Export Excel · Delete
 │                             (⚠️ no Submit/Approve/Reject actions exist — §3.5.5)
 ├─ edit header (line 349)  ──▶ push BudgetAddEditScreen (edit)
 └─ export  ──▶ PDF / Excel (budget_pdf_export.dart / budget_excel_export.dart)
```

**Import (SpreadsheetImportScreen)** — internal 3-stage flow, not routing:
```
/import   cash_book/import/spreadsheet_import_screen.dart
 stage 1 chooseFile   ──▶ <input type="file"> (csv/tsv/xlsx/xls/ods/numbers, ≤25 MB)
 stage 2 selectSheets ──▶ checkbox list of sheets → parse
 stage 3 review       ──▶ editable draft rows (dedupe vs existing) → "Import N rows"
        on success ──▶ pop(true) → caller refreshes entries
```

**Profile / Logout**
```
profile button (in Cashbook nav bar) ──▶ ProfilePage
 ├─ edit full_name / phone_no / role (save currently stubbed in Flutter)
 └─ Logout ──▶ signOut() ──▶ redirect guard → /login
```

#### 2.5.5 Dialogs, sheets & popups inventory

| Flutter | Where | React |
|---|---|---|
| `CupertinoAlertDialog` "check your email" | sign-up success | `<Dialog>` controlled by state |
| `CupertinoAlertDialog` "Signup failed" | sign-up error | `<Dialog>` / inline error |
| `CupertinoActionSheet` Import / Refresh | cash book list tray icon (`cash_book_list_screen.dart:40-52`) | `<DropdownMenu>` or `<Sheet>` |
| Confirm save / delete dialogs | add-edit entry, account delete, budget item edit | `<AlertDialog>` (shadcn) |
| Budget kebab action sheet (Edit / Export PDF / Export Excel / Delete) | budget detail (`budget_detail_screen.dart:335`) | `<DropdownMenu>` + confirm `<Dialog>`. **No submit/approve/reject actions exist today** — see §3.5.5 |

#### 2.5.6 Back-navigation & state passing rules

- **Back** = browser history. `Navigator.pop` → `navigate(-1)`; the iOS swipe-back
  becomes the browser back button. No custom back handling is needed.
- **Return-value pushes** (`await Navigator.push<bool>(...)`, e.g. the import
  screen) have no router analog; in React either
  (a) navigate to `/import` and, on success, `navigate(-1)` + invalidate the
  relevant queries, or (b) keep the import flow as a full-screen `<Dialog>`/route
  that reads/writes a small Zustand store on completion.
- **Object passing** (`arguments`/`extra`) → pass IDs in the URL (`/budget/detail/:id`)
  and fetch inside the page; use `location.state` only for non-serialisable
  convenience data (e.g. the `Account` object for the edit form).
- **Refresh-after-pop:** the Flutter code calls `ref.invalidate(...)` on pop
  (e.g. `cash_book_add_edit_screen.dart refresh()`). In React, invalidate the
  matching query keys after a successful mutation instead of on navigation.

### 2.6 Dead / unreferenced code (do **not** port)

These files have **zero references** from the live app (verified: nothing imports
them). They are leftovers — skip them to avoid wasted effort and false leads:

| File | Why it's dead |
|---|---|
| `lib/place.dart` (1075 lines) | Duplicate `MonthlyReportScreen`; never imported (the live one is `cash_book/by_month/ui/monthly_report_screen.dart`) |
| `lib/cash_book/data/cash_book_api.dart` | `CashBookApi` queries a **non-existent `cash_book` table** with `"DR"/"CR"` semantics; unused |
| `lib/cash_book/by_month/ui/by_month_screen.dart`, `dash_ui.dart`, `cash_book_monthly_view.dart` | Unreachable; `dash_ui`/`cash_book_monthly_view` are only imported by each other |
| `lib/cash_book/by_month/controller/monthly_statement_controller.dart`, `annual_report_provider.dart` | Unreferenced (the latter imports the legacy `monthly_cash_book_repository` stub) |
| `lib/cash_book/by_month/repository/monthly_cash_book_repository.dart` | Legacy `cashbook`/`DR`/`CR` stub — see the §5.2 warning |
| `lib/cash_book/by/month/helper/monthly_pdf_export.dart` | The whole `by/month/` directory is orphaned — the live copy is under `by_month/` |
| `lib/cash_book/controller/csv_helper.dart` | No importers (CSV export runs through other paths) |
| `lib/export/export_utility.dart` | No importers, despite being named as used in §6 |
| `lib/cash_book/by_month/helper/share_whatsapp_image.dart` | No importers; month-image capture lives in `monthly_report_screen.dart` |
| `lib/cash_book/ui/widget/finc_year.dart` | No importers (near-duplicate name of the live `financial_yeaer_selector.dart`) |
| `lib/account/controller/ledger_controller.dart` | Entire file is commented out |
| `lib/cash_book/repository/cash_book_repository.dart` (`EntryRepository`) + `lib/cash_book/model/cash_book_entry.dart` (`EntryModel`) | Class never instantiated anywhere — the live entry access is `entries_repository.dart` |
| `lib/ledger/repository.dart/ledger_repository.dart` (`LedgerRepository`) | Never imported; the live ledger reads are in `ledger/controller/ledger_controller.dart` |
| `lib/budget/model/budget_approval_model.dart` (`BudgetApproval`) + `budget_model.dart` `BudgetStatus` writes | Model is never constructed outside its own `fromMap`; nothing inserts into `budget_approvals` or advances `budgets.status` (§3.5.5, §4.5) |

Also effectively unused: the `printing` package — only a **commented-out**
`Printing.layoutPdf` in `account_export.dart`, so no print/preview library is
needed for parity.

---

## 3. Backend contract (Supabase) — unchanged, reused as-is

The React app talks to the **same Supabase project**. No backend rewrite is
required; the migration is a client-side re-implementation.

### 3.1 Configuration & environment variables

Flutter reads `SUPABASE_URL` / `SUPABASE_ANON_KEY` via `--dart-define`
(see `lib/app/supabase_init.dart`, `.vscode/launch.json`, `notes.txt`).
In React (Vite) use `VITE_*` env vars in a `.env` file:

```env
VITE_SUPABASE_URL=https://xqpyswjocnbsfvmsjdqn.supabase.co
VITE_SUPABASE_ANON_KEY=<anon-key>
```

`src/lib/supabase.ts`:

```ts
import { createClient } from '@supabase/supabase-js';

export const supabase = createClient(
  import.meta.env.VITE_SUPABASE_URL,
  import.meta.env.VITE_SUPABASE_ANON_KEY,
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);
```

> **Security:** `notes.txt` and `.vscode/launch.json` contain the anon key.
> The anon key is safe to ship (RLS protects data), but never ship a
> `service_role` key. Rotate the key referenced in the repo if it was ever private.

### 3.2 Auth flow (mirrors `auth_controller.dart` + `auth_provider.dart`)

| Current Dart | React |
|---|---|
| `AuthService.login()` → `signInWithPassword` | `supabase.auth.signInWithPassword({ email, password })` |
| `AuthService.logout()` → `signOut()` | `supabase.auth.signOut()` |
| `signUp({email, password})` | `supabase.auth.signUp({ email, password })` |
| `supabaseAuthStateProvider` StreamProvider | `supabase.auth.onAuthStateChange` + `useAuth()` context |
| `isSignedInProvider` | `!!session` from `useAuth()` |
| device session persistence | `persistSession: true` (localStorage) |

`useAuth` (context provider) exposes `{ session, user, loading, signIn, signOut, signUp }`
and subscribes once to `onAuthStateChange`.

> The legacy Firebase Cloud Function `functions/index.js` (`supabaseLogin`) proxies
> email/password to Supabase. It is **not needed** in React — call
> `supabase.auth.signInWithPassword` directly from the browser (as the Flutter app
> already does). Keep the function only if a server-side login is required.

### 3.3 Database schema (authoritative)

Exported from the live Supabase project. Column names/types **must** be matched
exactly by the React client — several quirks below are easy to get wrong.

```sql
-- ── profiles (1:1 with auth.users) ─────────────────────────────
profiles (
  id          uuid PRIMARY KEY REFERENCES auth.users(id),
  full_name   text,
  phone_no    text,          -- NOT "phone"
  role        text,
  created_at  timestamptz DEFAULT now()
)

-- ── calendar_years (referenced by accounts.year_id, entries.year_id) ──
calendar_years (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  year       integer NOT NULL UNIQUE,
  is_locked  boolean DEFAULT false,
  created_at timestamptz DEFAULT now()
)

-- ── accounts ───────────────────────────────────────────────────
accounts (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name               text NOT NULL,
  description        text,
  account_type       text DEFAULT 'custom',
  limit_amount       numeric CHECK (limit_amount >= 0),
  limit_period       text DEFAULT 'monthly'
                       CHECK (limit_period IN ('monthly','yearly','weekly')),
  parent_account_id  uuid REFERENCES accounts(id),          -- self-FK
  year               numeric,                                -- numeric, not int
  year_id            uuid REFERENCES calendar_years(id),
  user_id            uuid NOT NULL REFERENCES auth.users(id),
  created_at         timestamptz DEFAULT now()
)

-- ── entries (the cash book) ────────────────────────────────────
entries (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  date            date NOT NULL DEFAULT now(),   -- DATE, not timestamptz
  amount          numeric NOT NULL,
  type            text NOT NULL CHECK (type IN ('debit','credit')),
  category        text,
  description     text,
  account_id      uuid NOT NULL REFERENCES accounts(id),
  sub_account_id  uuid,                          -- no FK; UNUSED by client
  year_id         uuid REFERENCES calendar_years(id),
  user_id         uuid NOT NULL REFERENCES auth.users(id),
  created_at      timestamptz DEFAULT now()
)

-- ── ledger_entries (denormalised per-account ledger; UNUSED by client) ──
ledger_entries (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id uuid REFERENCES accounts(id),
  entry_id   uuid REFERENCES entries(id),
  date       date NOT NULL,
  amount     numeric NOT NULL,
  type       text CHECK (type IN ('debit','credit')),
  created_at timestamptz DEFAULT now()
)

-- ── opening_balances (manually set, one row read per year) ──────
opening_balances (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid REFERENCES auth.users(id),
  year        numeric,
  description text,
  type        text,
  amount      numeric,
  created_at  timestamptz NOT NULL DEFAULT now()
)

-- ── budgets ────────────────────────────────────────────────────
budgets (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name            text NOT NULL,
  year            integer NOT NULL,
  year_type       text NOT NULL DEFAULT 'calendar',
  type            text NOT NULL DEFAULT 'annual',
  status          text NOT NULL DEFAULT 'draft',
  account_id      uuid REFERENCES accounts(id),
  notes           text,
  approved_by     text,
  approved_at     timestamptz,
  opening_balance numeric,
  user_id         uuid NOT NULL REFERENCES auth.users(id),
  created_at      timestamptz DEFAULT now()
)

-- ── budget_items ───────────────────────────────────────────────
budget_items (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id        uuid NOT NULL REFERENCES budgets(id),
  account_id       uuid NOT NULL REFERENCES accounts(id),
  budgeted_amount  numeric NOT NULL DEFAULT 0,
  previous_actual  numeric NOT NULL DEFAULT 0,
  created_at       timestamptz DEFAULT now()
)

-- ── budget_approvals ───────────────────────────────────────────
budget_approvals (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  budget_id  uuid NOT NULL REFERENCES budgets(id),
  action     text NOT NULL,
  user_id    uuid NOT NULL REFERENCES auth.users(id),
  comment    text,
  created_at timestamptz DEFAULT now()
)
```

#### 3.3.1 Schema quirks & mismatches to port around

These are confirmed differences between the DB and the current Flutter code —
get them right in React and you avoid silent data bugs:

1. **`accounts.parent_account_id`** is the real column (self-FK). ✅ `AccountModel.fromMap`
   reads it correctly. ⚠️ `monthly_summary_provider.dart:195` reads `a['parent_id']`
   (a column that does **not** exist) → sub-account rollups silently come back
   `null` there. **In React always use `parent_account_id`.**
2. **`profiles.phone_no`** is the column. ⚠️ `UserProfile.toJson()` writes `phone_no`
   but `UserProfile.fromJson()` reads `json['phone']` → the phone number never
   round-trips. **Read/write `phone_no` in React.**
3. **`entries.date` is `date`** (no time part), though the client writes
   `date.toIso8601String()` (with time) and others compare against
   `'$year-01-01'` strings. Postgres truncates on write; keep sending `YYYY-MM-DD`
   to be explicit.
4. **`entries.sub_account_id` exists but is never used.** The add/edit screen resolves
   the picked sub-account into `_selectedAccountId` (`cash_book_add_edit_screen.dart:125`)
   and stores **that id in `account_id`** — both `entries_repository.dart addEntry`
   (line 43) and the update map (line 443) write only `account_id`; the
   `subAccountId` parameter is accepted but ignored. So `sub_account_id` is a dead
   column. Port the real behaviour (write the chosen id to `account_id`); ignore or
   drop `sub_account_id`.
5. **`accounts.year` is `numeric`**, filtered with `.eq('year', year)` (int) in
   `monthly_summary_provider.dart:185` and `budget_providers.dart:126`. Works, but
   type it `number` in TS and compare numerically.
6. **`limit_period`** is constrained to `'monthly' | 'yearly' | 'weekly'` — **not**
   quarterly/annual.
7. **`calendar_years` + the `year_id` FKs on `accounts`/`entries` are unused by the
   client.** The app scopes by the `year` column and a client-side year picker
   (`financial_yeaer_selector.dart` → `yearProvider`). Port the same behaviour; keep
   `year_id` out of the write path unless you intentionally adopt `calendar_years`
   (see also `is_locked` for locked-year enforcement).
8. **`ledger_entries` is unused by the client.** The Ledger screen queries
   `entries` directly. Nothing to port — but if you later want a denormalised
   ledger, the table is already there.
9. **`opening_balances` is read as one row per year**: `select('amount').eq('year', year).maybeSingle()`.
   Note there is **no `user_id` filter** in that query — correctness depends on RLS
   scoping rows to the current user. Keep the RLS policy for this table.
10. **`AccountModel.toMap()` omits `user_id`**, yet `accounts.user_id` is
    `NOT NULL`. `account_repositry.dart` inserts `acc.toMap()` directly (would fail
    the constraint); the working paths (`create_ac.dart`, `account_add_screen.dart`)
    add `user_id` explicitly. **Always send `user_id` on account insert.**
11. **`budgets`/`budget_items`/`budget_approvals`** carry their enum-ish values as
    plain `text` with **defaults only** (no CHECK constraints) — the `'draft' |
    'submitted' | 'approved' | 'rejected'` etc. vocabularies are enforced in Dart
    (`budget_model.dart`). Re-enforce them in TS with a union type + Zod.

> All tables are expected to have **RLS enabled**, scoping rows to
> `user_id = auth.uid()` (budget children via their parent budget). Verify the
> policies exist before shipping; the browser client relies on them entirely since
> it uses the **anon** key. Budget DDL/RLS drafts live in `notes.txt`
> ("BUDGET MODULE — Supabase Migration SQL").

### 3.4 TypeScript models (Dart model → interface)

```ts
// types/entry.ts  (was cash_book/model/cash_book_entry.dart)
export type EntryType = 'debit' | 'credit';
export interface Entry {
  id: string;
  date: string;             // 'YYYY-MM-DD' (DB column is `date`)
  amount: number;
  type: EntryType;
  category?: string | null;
  description?: string | null;
  account_id: string;
  sub_account_id?: string | null;  // present in DB, unused by current client
  year_id?: string | null;         // → calendar_years.id (unused by client)
  user_id?: string;
  created_at?: string;
  accounts?: { name?: string } | null; // joined for display
}
```

```ts
// types/account.ts  (was account/model/account_model.dart)
export type LimitPeriod = 'monthly' | 'yearly' | 'weekly';
export interface Account {
  id: string;
  name: string;
  description?: string | null;
  account_type: string;                  // default 'custom'
  limit_amount?: number | null;          // CHECK >= 0
  limit_period?: LimitPeriod | null;     // DB default 'monthly'
  parent_account_id?: string | null;     // self-FK → accounts.id
  year?: number | null;                  // DB column is `numeric`
  year_id?: string | null;               // → calendar_years.id (unused)
  user_id: string;                       // NOT NULL — always send on insert
  created_at?: string;
}
```

```ts
// types/profile.ts  (was user_profile/model/user_profile_model.dart)
export interface Profile {
  id: string;                 // = auth.users.id
  full_name?: string | null;
  phone_no?: string | null;   // ⚠️ NOT `phone`
  role?: string | null;
  created_at?: string;
}
```

```ts
// types/opening-balance.ts  (was opening_balance/*)
export interface OpeningBalance {
  id: string;
  user_id?: string | null;
  year?: number | null;         // numeric in DB
  description?: string | null;
  type?: string | null;
  amount?: number | null;
  created_at: string;
}
```

```ts
// types/calendar-year.ts  (table exists; unused by current client)
export interface CalendarYear {
  id: string;
  year: number;
  is_locked: boolean;
  created_at?: string;
}
```

```ts
// types/ledger-entry.ts  (table exists; unused by current client)
export interface LedgerEntry {
  id: string;
  account_id?: string | null;
  entry_id?: string | null;
  date: string;                 // 'YYYY-MM-DD'
  amount: number;
  type?: EntryType | null;
  created_at?: string;
}
```

```ts
// types/budget.ts  (was budget/model/*.dart)
export type BudgetType = 'annual' | 'supplementary' | 'emergency' | 'revised';
export type YearType = 'calendar' | 'financial';
export type BudgetStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface Budget {
  id: string; name: string; year: number;
  year_type: YearType; type: BudgetType; status: BudgetStatus;
  account_id?: string | null; account_name?: string | null;
  notes?: string | null; approved_by?: string | null; approved_at?: string | null;
  created_at: string; user_id: string; opening_balance?: number | null;
  accounts?: { id: string; name: string } | null;
}

export interface BudgetItem {
  id: string; budget_id: string; account_id: string;
  budgeted_amount: number; previous_actual: number;
  account_name?: string | null; account_type?: string | null;
  actual_income?: number | null; actual_expense?: number | null;
}

export type BudgetApprovalAction = 'submitted' | 'approved' | 'rejected' | 'revised';
export interface BudgetApproval {
  id: string; budget_id: string; action: BudgetApprovalAction;
  user_id: string; comment?: string | null; created_at: string;
}
```

**Derived logic to re-implement as pure functions (unit-testable):**

- `Budget.periodStart` / `periodEnd` / `previousPeriod` / `yearLabel` / `dateRange`
  (see `budget_model.dart`).
- `BudgetItem`: `actualAmount`, `utilizationPercent = actualExpense/budgeted*100`,
  `remainingBalance = budgeted - actualExpense`, `variance = actualExpense - budgeted`.
- `MonthlyCashSummary`: `closingBalance = opening + receipts - expenses`.
- `LedgerEntry` (join `accounts(name)`).

```ts
// budget period helpers (port of budget_model.dart getters)
export function periodStart(b: Pick<Budget, 'year' | 'year_type'>) {
  return b.year_type === 'financial'
    ? new Date(b.year, 3, 1)        // Apr 1
    : new Date(b.year, 0, 1);       // Jan 1
}
export function periodEnd(b: Pick<Budget, 'year' | 'year_type'>) {
  return b.year_type === 'financial'
    ? new Date(b.year + 1, 2, 31, 23, 59, 59)
    : new Date(b.year, 11, 31, 23, 59, 59);
}
```

---

### 3.5 API flow — complete Supabase call inventory

Every network call in the Flutter app goes through `Supabase.instance.client`.
There is **no RPC, no Edge Function, no Realtime channel and no Storage bucket**
in use — the surface is pure PostgREST + GoTrue (§10 #20), so the browser port
talks to the identical API with `@supabase/supabase-js`. This section is
authoritative: **anything not listed here is dead code** (§2.6, §3.5.5).

#### 3.5.1 GoTrue (auth) calls

| # | Call | Call site | React equivalent |
|---|---|---|---|
| A1 | `auth.signInWithPassword({ email, password })` | `auth_controller.dart:11` ← `login_screen.dart` | `supabase.auth.signInWithPassword()` |
| A2 | `auth.signUp({ email, password })` | `sign_up_screen.dart:19` | `supabase.auth.signUp()` |
| A3 | `auth.signOut()` | `auth_controller.dart:18` | `supabase.auth.signOut()` |
| A4 | `auth.onAuthStateChange` (stream) | `auth_provider.dart:9`, `auth_repository.dart:11` | `supabase.auth.onAuthStateChange((ev, s) => …)` inside `useEffect` |
| A5 | `auth.currentUser` (sync read) | `auth_controller.dart:21,25`; `entries_repository.dart:44`; `account_add_screen.dart:94`; `create_ac.dart:58`; `budget_repository.dart:43,55`; `spreadsheet_import_repository.dart:70` | `(await supabase.auth.getUser()).data.user` |

No custom session code exists — `supabase_flutter` persists to
`shared_preferences`; `supabase-js` persists to `localStorage` by default
(`persistSession: true`).

#### 3.5.2 PostgREST table inventory

Column lists are quoted exactly as written today. `in` lists are the
`account_id = in([selected, …children])` pattern from `ledger_controller.dart`.

**`entries` — 16 operations**

| # | Verb | Select / payload | Filters | Order | Call site |
|---|---|---|---|---|---|
| E1 | select | `*, accounts(name)` | `date >= 'YYYY-01-01'`, `date < '(YYYY+1)-01-01'` | `date` desc | `entries_repository.dart:20` |
| E2 | select | `*, accounts(*)` | same (string range) | `date` desc | `cash_book_controller.dart:12` |
| E3 | insert | `{user_id, date, amount, type, description, account_id}` | — | — | `entries_repository.dart:43` |
| E4 | update | `{…}` | `id = eq` | — | `entries_repository.dart:60` |
| E5 | delete | — | `id = eq` | — | `entries_repository.dart:67` |
| E6 | select | `*, accounts(name)` | `id = eq` → `maybeSingle()` | — | `ledger_details_controller.dart:8` |
| E7 | delete | — | `id = eq` | — | `ledger_details_controller.dart:19` |
| E8 | select | `account_id, amount, type` | `date >= Jan-1`, `date <= now` | — | `account_total_provider.dart:16` |
| E9 | select | `type, amount` | `date >= Jan-1`, `date < monthStart` | — | `monthly_summary_provider.dart:165` |
| E10 | select | `type, amount, account_id` | `date >= monthStart`, `date <= monthEnd` | `date` asc | `monthly_summary_provider.dart:204` |
| E11 | select | `amount, type` | `date < from`, `account_id = in([…])` | — | `ledger_controller.dart:88` |
| E12 | select | `*, accounts(name)` | `date >= from`, `date <= to`, `account_id = in([…])` | — | `ledger_controller.dart:108` |
| E13 | select | `account_id, type, amount` | `date >= periodStart`, `date <= periodEnd` | — | `budget_repository.dart:98` |
| E14 | select | `account_id, type, amount` | `date >= prev.from`, `date <= prev.to` | — | `budget_repository.dart:143` |
| E15 | select | `date, amount, type, description, account_id` | `user_id = eq`, `date >= start`, `date < end` | — | `spreadsheet_import_repository.dart:33` |
| E16 | insert | batch of ≤100 rows | — | — | `spreadsheet_import_repository.dart:55` |

Consumer map: E1 → cash-book year views; E2 → `entriesListProvider` (list +
client-side filter/sort); E8 → account in/out totals; E9/E10 → monthly + annual
chart; E11/E12 → ledger; E13/E14 → budget actuals.

**`accounts` — 13 operations**

| # | Verb | Select / payload | Filters | Order | Call site |
|---|---|---|---|---|---|
| A1 | select | `*` | `year = eq` | — | `account_controller.dart:14` |
| A2 | select | `*` | `year = eq` | `name` asc | `ledger_controller.dart:130` |
| A3 | select | `*` | `year = eq` | `name` asc | `budget_providers.dart:126` |
| A4 | select | `*` | `year = eq` | — | `monthly_summary_provider.dart:182` |
| A5 | select | `*` | — | `name` asc | `account_repositry.dart:8` |
| A6 | select | `*` | — | `name` asc | `ledger_repository.dart:72` (dead — §2.6) |
| A7 | select | `*` | — | `name` asc | `spreadsheet_import_repository.dart:18` |
| A8 | select | `id` | `parent_account_id = eq(parent)` | — | `ledger_controller.dart:77` |
| A9 | insert | `{user_id, id(uuid v4), parent_account_id, name, description, account_type:'custom', limit_amount:0, year}` | — | — | `create_ac.dart:57` |
| A10 | insert | `{user_id, id(uuid v4), name, description, account_type, limit_amount}` — **no `year`** ⚠️ | — | — | `account_add_screen.dart:106` |
| A11 | insert | `toMap()` — **no `user_id`** ⚠️ (unused path) | — | — | `account_repositry.dart:17` |
| A12 | update | `toMap()` | `id = eq` | — | `account_repositry.dart:21` |
| A13 | delete | — | `id = eq` | — | `account_repositry.dart:25` |

**`budgets` — 5 operations**

| # | Verb | Select / payload | Filters | Order | Call site |
|---|---|---|---|---|---|
| B1 | select | `*, accounts(id, name)` | optional `year = eq` | `created_at` desc | `budget_repository.dart:16` |
| B2 | select | `*, accounts(id, name)` | `id = eq` → `maybeSingle()` | — | `budget_repository.dart:27` |
| B3 | insert | full map, `id` stripped, `user_id` injected → `.select().single()` | — | — | `budget_repository.dart:44` |
| B4 | update | full map, `user_id` injected → `.select().single()` | `id = eq` | — | `budget_repository.dart:56` |
| B5 | delete | — | `id = eq` | — | `budget_repository.dart:68` |

**`budget_items` — 7 operations**

| # | Verb | Select / payload | Filters | Order | Call site |
|---|---|---|---|---|---|
| I1 | select | `*, accounts(id, name, account_type, parent_account_id)` | `budget_id = eq` | `created_at` asc | `budget_repository.dart:89` |
| I2 | select | `id` | `budget_id = eq`, `account_id = eq` → `maybeSingle()` | — | `budget_repository.dart:191` |
| I3 | insert | one row per item, **N sequential calls** | — | — | `budget_repository.dart:178` |
| I4 | update | `{budgeted_amount, previous_actual}` | `id = eq` | — | `budget_repository.dart:200` |
| I5 | delete | — | `budget_id = eq` | — | `budget_repository.dart:169` |
| I6 | select | `budget_id` | `account_id = eq` | — | `account_edit_screen.dart:47` |
| I7 | delete | — | `budget_id = eq`, `account_id = eq` | — | `account_edit_screen.dart:80` |

**`budget_approvals`, `opening_balances`, `profiles`**

| # | Table | Verb | Select / payload | Filters | Call site |
|---|---|---|---|---|---|
| P1 | `budget_approvals` | delete | — | `budget_id = eq` | `budget_repository.dart:67` — cascade only; **no insert/list exists** (§4.5) |
| O1 | `opening_balances` | select | `amount` | `year = eq` → `maybeSingle()` | `opening_balance_controller.dart:10`, `monthly_summary_provider.dart:152` — read-only (§5.1) |
| R1 | `profiles` | select | `*` | `id = eq` → `.single()` | `user_profile_provider.dart:14` |
| R2 | `profiles` | insert | `toJson()` | — | `user_profile_provider.dart:34` — first-login bootstrap |

**Totals:** 16 + 13 + 5 + 7 + 1 + 1 + 2 = **45 live operations**, plus the GoTrue
calls above. Everything else that touches Supabase is dead (§2.6).

#### 3.5.3 Write-path flows (end-to-end)

**Add / edit / delete cash-book entry** (§2.5.1)
```
EntryForm.submit
  └─ EntriesRepository.addEntry()            ── E3 insert
       └─ ref.invalidate(entriesListProvider)
       └─ ref.invalidate(groupedEntriesProvider)
       └─ ref.invalidate(monthlyTotalsProvider)   (re-derives; reads O1)
```
⚠️ `addEntry` catches `PostgrestException` and only `log()`s it — the UI reports
success even when the insert fails (`entries_repository.dart:51-55`).

**Save budget** (§2.5.4) — `budget_add_edit_screen.dart:403-415`
```
onSave
  ├─ new  → createBudget()   ── B3 insert … .select().single()
  │          └─ saveBudgetItems() ── I5 delete by budget_id ─▶ I3 insert ×N
  └─ edit → updateBudget()   ── B4 update … .select().single()
             └─ per-item edit ── I2 probe ─▶ I4 update | I3 insert
invalidate: budgetListProvider · budgetItemsProvider(budget) · budgetSummaryProvider(budget)
```

**Delete budget** — `budget_detail_screen.dart:403-419`
```
onDelete → deleteBudget(id)
  ├─ budget_items      delete where budget_id     (budget_repository.dart:66)
  ├─ budget_approvals  delete where budget_id     (…:67)   ← only touch of this table
  ├─ budgets           delete where id            (…:68)
  └─ ref.invalidate(budgetListProvider)
Order is mandatory — the app never relies on DB FK cascade.
```

**Spreadsheet import** (§4.6)
```
Pick file → parse locally (CSV · XLSX · ODS · Numbers/zip)
  ├─ A7  accounts select                              → resolve names → ids
  ├─ E15 entries select (user_id + date window)        → dedupe signatures
  └─ confirm → E16 entries insert, batches of 100
```

**Account create / edit + budget assignment** (§2.5.3)
```
CreateAccountDialog._save  ── A9  insert (user_id + year present)
AccountAddScreen._save     ── A10 insert (user_id, NO year) ⚠️
AccountEditScreen._save    ── A12 update by id → invalidate(accountsListProvider)
AccountEditScreen toggle   ── I6 select / I7 delete / I4|I3 upsert
```

**Ledger read** (§2.5.2)
```
open ledger
  ├─ A2 accounts select where year            → parent list + "All Accounts"
  └─ on account select
       ├─ A8 accounts select where parent_account_id = id → child ids
       ├─ E11 entries select lt(from) + account_id in […] → opening balance
       └─ E12 entries select range + account_id in […]    → rows
```

#### 3.5.4 Query-key & invalidation map

Flutter invalidates providers after every mutation; mirror it with TanStack keys
and `queryClient.invalidateQueries({ queryKey: [...] })` (prefix match) from each
mutation's `onSuccess`.

| Flutter provider | Suggested key | Invalidated after ops |
|---|---|---|
| `entriesListProvider` | `['entries', year]` | E3, E4, E5, E7, E16 |
| `entriesRepositoryProvider` | `['entries', year, 'with-accounts']` | E3–E5 |
| `groupedEntriesProvider` | `['grouped-entries', year]` | E3–E5 |
| `monthlyTotalsProvider` | `['monthly-totals', year]` | E3–E5 |
| `yearOpeningBalanceProvider` | `['opening-balance', year]` | O1 (read-only) |
| `accountTotalsProvider` | `['account-totals', year]` | E3–E5, A9–A13 |
| `monthlySummaryProvider` | `['monthly-summary', year, month]` | E3–E5, O1 |
| `annualChartProvider` | `['annual-chart', year]` | E3–E5, O1 |
| `accountsListProvider` | `['accounts', year]` | A9–A13 |
| `budgetListProvider` | `['budgets']` | B3–B5 |
| `budgetDetailProvider(id)` | `['budget', id]` | B4 |
| `budgetItemsProvider(budget)` | `['budget-items', budgetId]` | I3–I5, I7 |
| `userProfileProvider` | `['profile', userId]` | R2 |

#### 3.5.5 Confirmed non-flows — do **not** port these

| Claimed capability | Reality in the code |
|---|---|
| Budget submit / approve / reject | **Not implemented.** No `budget_approvals` insert, no `budgets.status` write, and no such actions in the detail kebab sheet (§4.5) |
| Edit the yearly opening balance | **Not implemented.** `opening_balances` is read-only (O1, §5.1). The dialog in `budget_detail_screen.dart` edits `budgets.opening_balance` — a different table and column |
| Save the user profile | **Not implemented.** `userProfileProvider` only reads (R1) or bootstraps (R2); `saveProfile` is commented out (§4.7) |
| Print / PDF preview via `printing` | No live pipeline — only a commented-out `Printing.layoutPdf`; exports are generated and then shared or written to disk directly |
| RPC / Edge Function / Realtime / Storage | **None.** The lone Cloud Function (`supabaseLogin`) is a Firebase hosting rewrite, not app data flow |

#### 3.5.6 Cross-cutting call semantics

1. **`user_id` injection.** Every insert that must satisfy `user_id NOT NULL`
   writes `auth.currentUser?.id ?? ''` (E3, A9, A10, B3, B4, E16). Against a `uuid`
   column the empty string raises *`invalid input syntax for type uuid: ""`*.
   Resolve the user before the call:
   ```ts
   const { data: { user } } = await supabase.auth.getUser();
   if (!user) throw new Error('Not authenticated');
   payload.user_id = user.id;
   ```
2. **Error swallowing.** `entries_repository.addEntry` / `deleteEntry`
   (`:51-55`, `:66-69`) and both account-create screens catch and `log()` /
   `debugPrint` only — the UI reports success on failure. Only `budget_repository`
   and `spreadsheet_import_repository` rethrow. In React, always `throw error` from
   the `queryFn` / `mutationFn` so React Query surfaces it to the toast layer.
3. **No pagination.** No `.range()` / `limit` call is active — the block in
   `cash_book_repository.dart:51-54` is commented out. Whole-year lists are fetched
   and then filtered/sorted **client-side** (`cash_book_controller.dart:21-68`).
   Port as-is for parity unless volume forces server-side paging.
4. **String vs ISO date bounds.** E1/E2 build ranges as `'$year-01-01'` strings;
   everything else uses `DateTime.toIso8601String()`. Postgres truncates the
   timestamp against a `date` column, so both work — but the port should funnel all
   bounds through the single `toDateOnly()` helper (§3.4) to avoid
   `timestamptz`-shaped bugs.
5. **N+1 writes.** `saveBudgetItems` inserts one row per item sequentially (I3), and
   the importer inserts in ≤100-row batches (E16). Prefer a single bulk
   `.insert([...])` in React for both.
6. **Partial-failure contract.** The importer records per-row failures in
   `SpreadsheetImportResult.failedRows` rather than aborting the batch loop; keep
   that shape in the React `mutationFn` return type (§4.6).

---

## 4. Module-by-module conversion

### 4.1 Auth

| Flutter file | React file | Notes |
|---|---|---|
| `auth/ui/login_screen.dart` | `features/auth/LoginPage.tsx` | email+password; on success `navigate('/')`; shows error text |
| `auth/ui/sign_up_screen.dart` | `features/auth/SignUpPage.tsx` | `auth.signUp`; show "check email" dialog |
| `auth/ui/auth_gate.dart` | `routes/ProtectedRoute.tsx` | redirect logic |
| `auth/controller/auth_controller.dart` | `features/auth/useAuth.tsx` | `signIn/signOut` wrappers |
| `auth/auth_repository.dart` | (folded into `useAuth` + supabase client) | providers → React Query/context |
| `auth/controller/widget/logout_button.dart` | `components/LogoutButton.tsx` | |

> Note: `login_screen.dart` pre-fills `admin@rca.com` / `password123` as demo
> defaults. **Do not** carry these into production React.

```tsx
// features/auth/useAuth.tsx (sketch)
const AuthContext = createContext<AuthCtx | null>(null);
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session); setLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);
  const value = useMemo(() => ({
    session, loading, user: session?.user ?? null,
    signIn: (email: string, password: string) =>
      supabase.auth.signInWithPassword({ email, password }),
    signUp: (email: string, password: string) =>
      supabase.auth.signUp({ email, password }),
    signOut: () => supabase.auth.signOut(),
  }), [session, loading]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
export const useAuth = () => {
  const c = useContext(AuthContext);
  if (!c) throw new Error('no AuthProvider');
  return c;
};
```

### 4.2 Cash Book (entries)

| Flutter | React |
|---|---|
| `cash_book/model/cash_book_entry.dart` | `types/entry.ts` + `features/cashbook/api.ts` |
| `cash_book/repository/cash_book_repository.dart` | `features/cashbook/api.ts` (`fetchEntries`, `createEntry`, `updateEntry`, `deleteEntry`) |
| `cash_book/repository/entries_repository.dart` | merged into `api.ts` (uses global year) |
| `cash_book/controller/cash_book_controller.dart` | `features/cashbook/hooks.ts` (`useEntries`) — fetch by year + client-side filter/sort |
| `cash_book/controller/cash_book_filter.dart` / `model/cash_book_filter.dart` | `stores/cashbookFilterStore.ts` |
| `cash_book/controller/cash_book_group_provider.dart` | `features/cashbook/useGroupedEntries.ts` — `groupedEntriesProvider` (entries grouped by `YYYY-MM`) + `monthlyTotalsProvider` (running monthly receipts/expenses seeded from the year opening balance); invalidated by add/edit + import |
| `cash_book/ui/cash_book_dashboard.dart` | `features/cashbook/DashboardPage.tsx` |
| `cash_book/ui/cash_book_list_screen.dart` | `features/cashbook/EntryListPage.tsx` |
| `cash_book/ui/cash_book_add_edit_screen.dart` | `features/cashbook/AddEditEntryPage.tsx` |
| `cash_book/ui/annual_barline_chart.dart` | `features/cashbook/components/AnnualChart.tsx` (Recharts) |
| `cash_book/ui/widget/financial_yeaer_selector.dart` | `components/YearSelector.tsx` + `stores/yearStore.ts` |
| `cash_book/by_month/**` | `features/cashbook/monthly/**` |

**Year selection (global).** `yearProvider` is a `StateProvider<int>` defaulting to
`DateTime.now().year`. Port to Zustand:

```ts
// stores/yearStore.ts
import { create } from 'zustand';
interface YearState { year: number; setYear: (y: number) => void; }
export const useYearStore = create<YearState>((set) => ({
  year: new Date().getFullYear(),
  setYear: (year) => set({ year }),
}));
```

Every query key includes `year` so changing the year re-fetches
(`queryKey: ['entries', year]`). `ref.invalidate(x)` → `invalidateQueries`.

**Entry CRUD** (port of `entries_repository.dart`):

```ts
// features/cashbook/api.ts
export async function fetchEntries(year: number) {
  const { data, error } = await supabase
    .from('entries')
    .select('*, accounts(name)')
    .gte('date', `${year}-01-01`)
    .lt('date', `${year + 1}-01-01`)
    .order('date', { ascending: false });
  if (error) throw error;
  return data as Entry[];
}

/** 'YYYY-MM-DD' — `entries.date` is a `date` column, not a timestamp (§3.3.1 #3). */
export const toDateOnly = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export async function addEntry(input: {
  date: Date; amount: number; type: EntryType;
  description?: string; account_id: string;
}) {
  const { data: { user } } = await supabase.auth.getUser();
  const { error } = await supabase.from('entries').insert({
    user_id: user!.id,
    date: toDateOnly(input.date),   // DB column is `date` → 'YYYY-MM-DD'
    amount: input.amount,
    type: input.type,
    description: input.description ?? null,
    account_id: input.account_id,
  });
  if (error) throw error;
}
```

**Add/Edit screen behavior** (`cash_book_add_edit_screen.dart`) — reproduce exactly:

1. Segmented control: **Receipt** (green) / **Expense** (red) → maps to
   `type='debit'` / `type='credit'`.
2. Amount input (₹). Must be `> 0`.
3. Account picker is **two-level**: pick a parent account (`parent_account_id = null`)
   then a sub-account. The **sub-account id is what is stored** in `account_id`.
   `_buildAccountTree(accounts)` groups by `parentId`.
4. Date picker; max date = today; a date in a previous month triggers a warning.
5. Description (optional).
6. Save → confirmation dialog → invalidate `['entries', year]`.
7. Edit mode: pre-fill fields; allow delete with confirmation.

**List screen** (`cash_book_list_screen.dart`) — client-side filtering/sorting ported
from `cash_book_controller.dart`:

```ts
const { data: entries = [] } = useEntries(year);
const { type, search, fromDate, toDate, sort } = useCashbookFilterStore();
const filtered = useMemo(() => {
  let list = entries;
  if (type !== 'all') list = list.filter((e) => e.type === type);
  if (fromDate) list = list.filter((e) => new Date(e.date) >= fromDate);
  if (toDate)   list = list.filter((e) => new Date(e.date) <= toDate);
  if (search.trim()) {
    const q = search.toLowerCase();
    list = list.filter((e) =>
      (e.description ?? '').toLowerCase().includes(q) ||
      String(e.amount).includes(q));
  }
  return [...list].sort(sortComparator(sort)); // date_asc|date_desc|amount_asc|...
}, [entries, type, search, fromDate, toDate, sort]);
```

Monthly totals are shown at the bottom (receipts + expenses per month).

**Dashboard** (`cash_book_dashboard.dart`) — reproduces KPIs computed by iterating
all 12 months (see §5), plus the annual bar+line chart (`annualChartProvider` loops
months 1..12, each calling `monthlySummaryProvider`). In React, fetch the 12 monthly
summaries in one `useQuery(['annualChart', year])` and render with Recharts
(`<ComposedChart>` with `<Bar>` receipts/expenses and `<Line>` closing balance).

### 4.3 Ledger

| Flutter | React |
|---|---|
| `ledger/model/ledger_entry.dart` | `types/ledger.ts` |
| `ledger/repository.dart/ledger_repository.dart` | `features/ledger/api.ts` |
| `ledger/controller/ledger_controller.dart` | `features/ledger/hooks.ts` |
| `ledger/controller/ledger_details_controller.dart` | detail hook |
| `ledger/ui/ledger_screen.dart` | `features/ledger/LedgerPage.tsx` |
| `ledger/ui/ledger_details_page.dart` | `features/ledger/LedgerDetailPage.tsx` |
| `ledger/ui/widgets/ledger_row.dart` | `features/ledger/components/LedgerRow.tsx` |
| `ledger/ui/monthly_ledger_list_screen.dart` | `features/ledger/MonthlyLedgerListPage.tsx` |
| `ledger/export/**` | `export/pdf.ts` (ledger PDF) |

**Opening-balance computation** (`ledger_controller.dart`, `_fetchLedger`):

1. If an account is selected, also include its children
   (`accounts.parent_account_id = selectedId`).
2. **Opening balance** = sum of `debit` − sum of `credit` for **entries before `from`**
   (optionally filtered to the account ids). The manual year opening balance is **not**
   added here (ledger uses pure entries-before-date; the dashboard adds the manual one).
3. **Range entries** = entries between `from` and `to` (inclusive) with
   `select('*, accounts(name)')`.

```ts
// features/ledger/api.ts
export async function fetchLedger({ from, to, accountId }: { from: Date; to: Date; accountId?: string }) {
  const accountIds: string[] = [];
  if (accountId) {
    accountIds.push(accountId);
    const { data: kids } = await supabase.from('accounts').select('id').eq('parent_account_id', accountId);
    accountIds.push(...(kids ?? []).map((k) => k.id));
  }
  let beforeQ = supabase.from('entries').select('amount,type').lt('date', toDateOnly(from));
  if (accountIds.length) beforeQ = beforeQ.in('account_id', accountIds);
  const { data: before } = await beforeQ;
  const openingBalance = (before ?? []).reduce(
    (sum, r) => sum + (r.type === 'debit' ? r.amount : -r.amount), 0);

  let q = supabase.from('entries').select('*, accounts(name)')
    .gte('date', toDateOnly(from)).lte('date', toDateOnly(to));
  if (accountIds.length) q = q.in('account_id', accountIds);
  const { data: entries } = await q;
  return { openingBalance, entries: (entries ?? []) as LedgerEntry[] };
}
```

**Screen state** (`ledger_screen.dart`): `selectedAccountId` ('' = All Accounts),
`viewMode` (grouped/flat), `sortOrder` (newest/oldest first), `from`/`to` (default:
current month). Account dropdown comes from `accountListProvider`
(`ledger/controller/ledger_controller.dart` line 126) which fetches accounts for the
selected year, filters to roots (`parentId == null`), and prepends "All Accounts".

### 4.4 Accounts

| Flutter | React |
|---|---|
| `account/model/account_model.dart` | `types/account.ts` |
| `account/repository/account_repositry.dart` | `features/accounts/api.ts` |
| `account/controller/account_controller.dart` | `features/accounts/hooks.ts` (`useAccounts`, `buildAccountTree`) |
| `account/controller/account_total_provider.dart` | `features/accounts/useAccountTotals.ts` |
| `account/ui/main_ac_page.dart` | `features/accounts/AccountsPage.tsx` |
| `account/ui/account_list_screen.dart` | `features/accounts/AccountListPage.tsx` |
| `account/ui/ac_tree.dart` | `features/accounts/components/AccountTree.tsx` |
| `account/ui/account_add_screen.dart` / `create_ac.dart` | `features/accounts/AccountFormPage.tsx` (create) |
| `account/ui/account_edit_screen.dart` | `features/accounts/AccountFormPage.tsx` (edit) |
| `export/account_export.dart` | `export/excel.ts` (accounts export) |

**Account totals** (`account_total_provider.dart`): fetch raw per-account
`{in: debitSum, out: creditSum}` for the selected year (from Jan 1 to now), then
**roll children up into parents recursively** (grandchildren included). Keep the
recursive `sumChildren` aggregation:

```ts
export function aggregateTotals(accounts: Account[], raw: Record<string, { in: number; out: number }>) {
  const childrenByParent = new Map<string, Account[]>();
  for (const a of accounts) if (a.parent_account_id)
    childrenByParent.set(a.parent_account_id,
      [...(childrenByParent.get(a.parent_account_id) ?? []), a]);
  const agg: Record<string, { in: number; out: number }> = { ...raw };
  const sumChildren = (pid: string): { in: number; out: number } => {
    let t = { in: 0, out: 0 };
    for (const c of childrenByParent.get(pid) ?? []) {
      if (agg[c.id]) { t.in += agg[c.id].in; t.out += agg[c.id].out; }
      const g = sumChildren(c.id); t.in += g.in; t.out += g.out;
    }
    return t;
  };
  for (const a of accounts) if (childrenByParent.has(a.id)) agg[a.id] = sumChildren(a.id);
  for (const a of accounts) agg[a.id] ??= { in: 0, out: 0 };
  return agg;
}
```

**Account tree** (`buildAccountTree`) groups accounts by `parentId` (root key `null`).
`ac_tree.dart` renders an expandable hierarchy — in React use a recursive component
with disclosure state (`useState<Set<string>>`).

**CRUD**: create/edit with name, type, description, optional parent (sub-account),
optional `limit_amount` + `limit_period` (`'monthly' | 'yearly' | 'weekly'`), and
`year` auto-set from the global year selector. **Always send `user_id`** — it is
`NOT NULL` and `AccountModel.toMap()` omits it (§3.3.1 #10). The parent column is
`parent_account_id` (self-FK). Delete with confirmation.

### 4.5 Budget

| Flutter | React |
|---|---|
| `budget/model/budget_model.dart` (+ enums) | `types/budget.ts` + `features/budget/budgetPeriod.ts` |
| `budget/model/budget_item_model.dart` | `types/budget.ts` + `features/budget/budgetItemCalc.ts` |
| `budget/model/budget_approval_model.dart` | `types/budget.ts` |
| `budget/repository/budget_repository.dart` | `features/budget/api.ts` |
| `budget/controller/budget_providers.dart` | `features/budget/hooks.ts` (`useBudgets`, `useBudget`, `useBudgetItems`, `useBudgetSummary`, `usePreviousYearActuals`) |
| `budget/ui/budget_list_screen.dart` | `features/budget/BudgetListPage.tsx` |
| `budget/ui/budget_add_edit_screen.dart` | `features/budget/BudgetFormPage.tsx` |
| `budget/ui/budget_detail_screen.dart` | `features/budget/BudgetDetailPage.tsx` |
| `budget/helper/budget_pdf_export.dart` | `export/pdf.ts` |
| `budget/helper/budget_excel_export.dart` | `export/excel.ts` |

**`fetchBudgetItemsWithActuals`** is the key query: load items joined with accounts
(`id, name, account_type, parent_account_id`), then load `entries`
(`account_id, type, amount`) for `[periodStart, periodEnd]`, accumulate
`actualIncomeByAccount` (debit) / `actualExpenseByAccount` (credit), and attach to
each item via `copyWith`.

**Previous-year actuals**: sum entries in `budget.previousPeriod`, keyed by account.
Frozen into `budget_items.previous_actual` at save time.

**Summary** (`BudgetSummary`): `totalBudgeted`, `totalActualIncome`,
`totalActualExpense`, `totalPrevious`, and derived `variance = expense − budgeted`,
`utilizationPercent`, `remainingBalance`.

**Approval workflow — NOT implemented in the client.** `BudgetStatus`
(`budget_model.dart:47`) and the `BudgetApproval` model
(`budget_approval_model.dart`) exist, but nothing ever writes them: there is **no**
`.from('budget_approvals').insert(...)` and **no** `budgets.status` transition
anywhere in `lib/`. Status is only ever *read* (list/detail badges) and defaulted
to `draft` on create (`budget_add_edit_screen.dart:403`); editing writes the whole
map back, so a status can never advance. The detail kebab sheet offers only
Edit / Export PDF / Export Excel / Delete. `budget_approvals` is touched by exactly
one statement — the cascade delete in `deleteBudget` (`budget_repository.dart:67`).
→ Port the read-only status badge, or treat the workflow as net-new scope (§10).

Cascade delete order (matters — see `deleteBudget`): `budget_items` →
`budget_approvals` → `budgets`.

### 4.6 Spreadsheet import

| Flutter | React |
|---|---|
| `cash_book/import/spreadsheet_file_reader.dart` | `features/import/readSpreadsheet.ts` (SheetJS) |
| `cash_book/import/spreadsheet_import_parser.dart` | `features/import/parse.ts` |
| `cash_book/import/spreadsheet_import_models.dart` | `features/import/types.ts` |
| `cash_book/import/spreadsheet_import_repository.dart` | `features/import/importEntries.ts` |
| `cash_book/import/spreadsheet_import_screen.dart` | `features/import/SpreadsheetImportPage.tsx` |
| `cash_book/import/cashbook_template_exporter.dart` | `export/excel.ts` (template) |

Flow (3 stages, see `_ImportStage`): **chooseFile → selectSheets → review**.
Behaviors to preserve:

- Accept `csv, tsv, xlsx, xls, ods, numbers`; reject files > 25 MB.
- Detect a header row, then map columns: `date, description, account, receipt,
  expense, type, amount`. `isComplete` requires date + account + (receipt|expense OR
  type+amount).
- Produce `ImportEntryDraft[]` where `type` derives from receipt/expense
  (receipt>0 → debit, expense>0 → credit) and `amount` follows `type`.
- De-duplicate against existing entries (signatures) and flag rows needing review.
- Bulk insert to `entries` with `user_id` from the session.
- `normalizeImportText` = trim → lowercase → strip non-alphanumerics.

Use SheetJS in the browser: `XLSX.read(arrayBuffer, { type: 'array' })` →
`XLSX.utils.sheet_to_json(ws, { header: 1 })`, and `XLSX.writeFile` for templates.

### 4.7 User profile

| Flutter | React |
|---|---|
| `user_profile/model/user_profile_model.dart` | `types/profile.ts` |
| `user_profile/controller/user_profile_provider.dart` | `features/profile/useProfile.ts` |
| `user_profile/ui/user_profile.dart` | `features/profile/ProfilePage.tsx` |
| `user_profile/ui/widget/user_profile_button.dart` | `components/UserProfileButton.tsx` |

The Flutter profile save is currently stubbed (commented out). In React, `upsert`
into **`profiles`** (the table exists — see §3.3), keyed on `id = auth.users.id`.
Fields: `full_name`, **`phone_no`** (not `phone`), `role`. Note
`user_profile_provider.dart` auto-creates a profile row when `select().single()`
finds none — replicate that first-login bootstrap (defaults: `role: 'user'`,
`full_name ← user_metadata.full_name`). ⚠️ `UserProfile.fromJson` reads
`json['phone']` while `toJson` writes `phone_no`; use `phone_no` consistently.

---

## 5. Derived business logic (must match exactly)

### 5.1 Opening balance (manual, per year) — **read-only in Flutter**

`yearOpeningBalanceProvider` (`opening_balance/controller/opening_balance_controller.dart`)
→ `opening_balances` `select('amount').eq('year', year).maybeSingle()`, default `0.0`.

> ⚠️ **There is no write path for `opening_balances` anywhere in the Flutter app** — no
> `insert` / `update` / `upsert` on that table exists in `lib/`, so the year opening
> balance is *seeded directly in the database*. The only "opening balance" dialog in the
> code (`_editOpeningBalance` in `budget_detail_screen.dart`) edits a **different** value:
> `budgets.opening_balance` (per-budget — §4.5 / §2.5.4), not this table. **Decide up front**
> whether the React port should (a) stay read-only, or (b) add a real editor that upserts on
> `(user_id, year)` (recommended — the table exists and is RLS-scoped).

**Caution:** the read query has no `user_id` filter and uses `maybeSingle()`, so it assumes
exactly one row per `year` — enforced by RLS, not a unique constraint (§3.3.1 #9). The
table also has unused `description` / `type` columns.

### 5.2 Monthly summary (`monthly_summary_provider.dart` — the live version)

For `monthKey = "YYYY-MM"`, with `monthFrom = new Date(y, m-1, 1)` and
`monthTo = new Date(y, m, 0)` (last day of the month):

```
yearOpening  = opening_balances.amount for `year` (or 0)
priorEntries = sum over entries in [Jan 1, monthFrom) of (+amount if debit else -amount)
openingBalance = yearOpening + priorEntries
receipts       = sum(amount where type = 'debit'  and date in [monthFrom, monthTo])
expenses       = sum(amount where type = 'credit' and date in [monthFrom, monthTo])
closingBalance = openingBalance + receipts - expenses
```

Also returns `receiptsByAccount` / `expensesByAccount` (keyed by `account_id`) and
`accountsById` (accounts where `year = year`).

```ts
// features/cashbook/monthlySummary.ts
export async function monthlySummary(year: number, month: number) {
  const monthFrom = new Date(year, month - 1, 1);
  const monthTo = new Date(year, month, 0, 23, 59, 59);

  const { data: ob } = await supabase.from('opening_balances')
    .select('amount').eq('year', year).maybeSingle();
  const yearOpening = Number(ob?.amount ?? 0);

  const { data: prior } = await supabase.from('entries')
    .select('type, amount')
    .gte('date', `${year}-01-01`)
    .lt('date', toDateOnly(monthFrom));
  const priorNet = (prior ?? []).reduce(
    (s, e) => s + (e.type === 'debit' ? e.amount : -e.amount), 0);

  const { data: rows } = await supabase.from('entries')
    .select('type, amount, account_id')
    .gte('date', toDateOnly(monthFrom))
    .lte('date', toDateOnly(monthTo))
    .order('date');

  const receiptsByAccount: Record<string, number> = {};
  const expensesByAccount: Record<string, number> = {};
  let receipts = 0, expenses = 0;
  for (const e of rows ?? []) {
    if (e.type === 'debit') {
      receipts += e.amount;
      receiptsByAccount[e.account_id] = (receiptsByAccount[e.account_id] ?? 0) + e.amount;
    } else {
      expenses += e.amount;
      expensesByAccount[e.account_id] = (expensesByAccount[e.account_id] ?? 0) + e.amount;
    }
  }
  const openingBalance = yearOpening + priorNet;
  return { monthKey: `${year}-${String(month).padStart(2, '0')}`,
    openingBalance, receipts, expenses,
    closingBalance: openingBalance + receipts - expenses,
    receiptsByAccount, expensesByAccount };
}
```

> ⚠️ `by_month/repository/monthly_cash_book_repository.dart` and
> `by_month/model/monthly_cash_summary.dart` are **legacy stubs** (they query a
> `cashbook` table with `"DR"/"CR"` types). Port only the **provider** version above.

### 5.3 Dashboard / annual chart

`annualChartProvider` loops months `1..12`, calling `monthlySummary` for each and
mapping to `MonthlyChartItem { openingBalance, monthLabel ('Jan'…), receipts,
expenses, closingBalance }`. The dashboard KPIs (total receipts/expenses/closing)
are the sum over those 12 items. In React, one query returns the 12 items.

---

## 6. Export / import library migration

| Flutter package | Used for | React replacement |
|---|---|---|
| `syncfusion_flutter_xlsio` (`account_export.dart`, `budget_excel_export.dart`, `export_utility.dart`, `monthly_export_excell.dart`) | build `.xlsx` | **SheetJS/exceljs** → `XLSX.utils.json_to_sheet` + `XLSX.writeFile`, or `exceljs` for styling |
| `pdf` + `printing` (`budget_pdf_export.dart`, `monthly_pdf_export.dart`, `export_utility.dart`) | build PDF | **jsPDF** + **jspdf-autotable** (tables), or `pdf-lib` |
| `share_plus` | native share sheet | `navigator.share({ files: [File] })` where supported; else trigger download |
| `path_provider` | temp file paths | not needed (Blob + `URL.createObjectURL` + `<a download>`) |
| `file_picker` / file read (`spreadsheet_file_reader.dart`) | pick + read spreadsheet | `<input type="file">` + `FileReader.arrayBuffer()` |
| `share_whatsapp_image.dart` | share month image | `html2canvas` → `navigator.share` / download |
| `intl` | date/number formatting | `Intl.NumberFormat` / `Intl.DateTimeFormat` |
| `rootBundle.load` (fonts/logo) | PDF assets | fetch from `/public` via `fetch()` → ArrayBuffer |

> ⚠️ The table above lists a few **dead** sources. `export_utility.dart` and
> `share_whatsapp_image.dart` have **no callers** (§2.6), and `printing` is only
> referenced in a **commented-out** line. Port the *live* exporters instead:
> `account_export.dart`, `budget_excel_export.dart`, `budget_pdf_export.dart`,
> `ledger_pdf_export.dart`, `cashbook_template_exporter.dart`,
> `by_month/helper/monthly_export_excell.dart`, `by_month/helper/monthly_pdf_export.dart`.
> The app's only font asset is `assets/Roboto-VariableFont_wdth,wght.ttf` (loaded for PDFs).

Common download helper:

```ts
export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
```

Currency is **INR (₹)** throughout — format with
`new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 })`.
Dates use `dd/MM/yyyy` where the Flutter code used `DateFormat('dd/MM/yyyy')`.

---

## 7. Config, build & deployment

| Flutter | React |
|---|---|
| `--dart-define=SUPABASE_URL=...` | `.env` → `VITE_SUPABASE_URL` |
| `firebase.json` + `functions/` (Firebase Hosting) | keep hosting; `npm run build` → deploy `dist/` |
| `.vscode/launch.json` env injection | `.env.local` (gitignored) + `.env.example` committed |
| `flutter analyze` | `tsc --noEmit` + `eslint` |
| `flutter test` | `vitest` + React Testing Library |
| `flutter build web` | `vite build` |

Suggested `package.json` scripts:

```json
{
  "scripts": {
    "dev": "vite",
    "build": "tsc --noEmit && vite build",
    "preview": "vite preview",
    "lint": "eslint . --ext .ts,.tsx",
    "test": "vitest run",
    "test:watch": "vitest"
  }
}
```

`vite.config.ts` `base: '/'` works for Firebase Hosting root; the Flutter app
already deploys to Firebase Hosting (`firebase.json`), so the React `dist/` can
reuse the same project. Verify the `deploy`/`functions` config still points at the
right directory after migration.

---

## 8. Testing plan

Port the two existing Dart tests; add unit tests for the pure logic extracted above.

| Flutter test | React test |
|---|---|
| `test/spreadsheet_import_test.dart` | `src/features/import/parse.test.ts` — column mapping, receipt/expense → type, `normalizeImportText`, de-duplication signatures, `isComplete` gate |
| `test/widget_test.dart` | `src/features/cashbook/*.test.tsx` — smoke render |

Recommended Vitest coverage (high value, no network):

- `monthlySummary` math with a mocked supabase client (opening + prior + month).
- `aggregateTotals` recursive parent/child/grandchild rollup.
- `buildAccountTree` grouping + root detection.
- `budgetPeriod` start/end for calendar vs financial years.
- Budget `utilizationPercent`, `remainingBalance`, `variance`.
- Import parser edge cases (missing date/account, blank rows, both receipt+expense).

Mock supabase with a chainable stub:

```ts
vi.mock('@supabase/supabase-js', () => ({ createClient: () => mockSupabase }));
```

---

## 9. Step-by-step migration checklist

**Phase 0 — scaffold**
1. `npm create vite@latest cashflow-react -- --template react-ts` in a sibling dir.
2. Install: `react-router-dom @supabase/supabase-js @tanstack/react-query zustand`
   plus `recharts`, `xlsx`, `jspdf jspdf-autotable`, `date-fns`, and Tailwind/shadcn.
3. Create `.env` / `.env.example`; add `src/lib/supabase.ts`.
4. Set up `QueryClientProvider`, `AuthProvider`, `BrowserRouter`.

**Phase 1 — data layer (pure, testable)**
5. Add `src/types/*.ts` (§3.4) and pure helpers (`monthlySummary`, `aggregateTotals`,
   `budgetPeriod`, import parser).
6. Write unit tests for them; get green.

**Phase 2 — auth + shell**
7. `LoginPage` / `SignUpPage` + `ProtectedRoute` + `useAuth`.
8. `AppShell` with sidebar nav (mirrors `home_screen.dart`) + `YearSelector` +
   `LogoutButton`.
9. Route table (§2.4) with lazy-loaded pages.

**Phase 3 — modules (in dependency order)**
10. Accounts (needed by everything): list, tree, form, totals.
11. Cash Book: dashboard, monthly view, entry list, add/edit, annual chart.
12. Ledger: filters, opening balance, grouped/flat rows, detail, monthly list.
13. Budget: list, form (items + previous actuals + opening balance), detail,
    summary cards, and the **read-only** status badge (the submit/approve/reject
    workflow is net-new scope — §3.5.5, §10 #19).

**Phase 4 — IO**
14. Spreadsheet import (3-stage flow) + template export.
15. PDF/Excel exports (cash book, accounts, budget, monthly) + share/download.
16. Opening-balance **read** path + the §10 #17 decision (stay read-only or add an
    `upsert` on `(user_id, year)`).

**Phase 5 — polish & parity**
17. Golden-path manual QA per module against the Flutter app.
18. Numbers/formats parity (₹ INR, dd/MM/yyyy).
19. Responsive layout (the Flutter app targets tablet/desktop).
20. Deploy to Firebase Hosting; smoke test auth + RLS on the deployed URL.

---

## 10. Risks, gotchas & open questions

1. **`parent_id` vs `parent_account_id` — RESOLVED.** The DB column is
   **`parent_account_id`** (§3.3, self-FK). `AccountModel.fromMap` already reads it
   correctly, but `monthly_summary_provider.dart:195` reads the non-existent
   `a['parent_id']` → sub-account rollups silently come back `null`. **Use
   `parent_account_id` everywhere in the port** (§3.3.1 #1).
2. **Two monthly-summary implementations** — only the provider version is live
   (§5.2). Do not port the legacy `cashbook`/`DR`/`CR` stub.
3. **No real-time subscriptions** in the Flutter app — plain selects + manual
   invalidation. Mirror this with React Query; don't introduce realtime unless asked.
4. **Client-side aggregation** — monthly summary, ledger opening balance and annual
   chart issue several sequential queries per render. Preserve the math but consider
   a Postgres view/RPC later (out of scope for parity).
5. **`year` scoping** — accounts and entries are always filtered by the global year.
   Missing the year filter in any query is a data-correctness bug.
6. **Auth demo credentials** in `login_screen.dart` must not ship.
7. **Anon key in repo** — rotate if it was ever private (§3.1).
8. **RLS** — verify policies exist for `profiles`, `accounts`, `entries`,
   `opening_balances`, `budgets`, `budget_items`, `budget_approvals` (and
   `calendar_years`/`ledger_entries` if you adopt them). The browser client uses the
   **anon** key and relies on `auth.uid()` entirely. `opening_balances` in
   particular is queried **without** a `user_id` filter (§3.3.1 #9), so RLS is the
   only thing preventing cross-user leakage.
9. **Profile page** save was stubbed in Flutter — decide whether to implement now.
   The **`profiles`** table exists (§3.3), so wiring `upsert` is low-risk; remember it
   auto-creates a row on first login and the column is `phone_no`.
10. **Visualization** — fl_chart bar+line (`annual_barline_chart.dart`,
    `monthly_bar_chart.dart`) must map to Recharts `ComposedChart`; check axis/tooltip
    parity.
11. **`profiles.phone_no`** — `UserProfile.fromJson` reads `json['phone']` while
    `toJson` writes `phone_no`, so the phone never round-trips (§3.3.1 #2). Read and
    write **`phone_no`** in React.
12. **`entries.sub_account_id` is a dead column** — the picked sub-account is written
    into `account_id` (`cash_book_add_edit_screen.dart:125`), and neither the insert
    nor update map touches `sub_account_id` (§3.3.1 #4). Port the real behaviour;
    don't start writing `sub_account_id`.
13. **Unused schema: `calendar_years`, `accounts.year_id`, `entries.year_id`,
    `ledger_entries`** — the current client never touches them (§3.3.1 #7–8). Port
    the client's actual behaviour (scope by the `year` column via `yearProvider`); do
    not invent `year_id` writes. `calendar_years.is_locked` is available if you want
    locked-year enforcement later.
14. **`accounts.user_id` is NOT NULL but `AccountModel.toMap()` omits it**
    (§3.3.1 #10). Always include `user_id` on account insert in React.
15. **`entries.date` is a `date` column** while the client writes full ISO
    timestamps (§3.3.1 #3). Send `YYYY-MM-DD` and keep filters as `gte`/`lt` on
    plain dates.
16. **Firebase Hosting rewrites `/login` → the `supabaseLogin` function**
    (`firebase.json`). If you reuse this config for the React `dist/`, that rewrite
    can shadow the SPA's `/login` route (the first matching rewrite wins). **Remove
    the `/login` function rewrite** and keep only `** → /index.html`; the SPA login
    page calls `signInWithPassword` directly (§3.2).
17. **The year opening balance has no write path** (`opening_balances` is read-only
    in Flutter — §5.1). Rows are seeded in the DB. Decide up front whether React
    stays read-only or adds an `upsert` on `(user_id, year)`.
18. **Dead code to ignore** — `place.dart`, `cash_book_api.dart`, the `by/month/`
    directory, `EntryRepository`/`LedgerRepository`, `BudgetApproval` and several
    others have no callers; see the inventory in §2.6 before porting anything from
    them.
19. **The budget approval workflow does not exist in the client.** `BudgetStatus`
    and `BudgetApproval` are modelled but never written: no `budget_approvals`
    insert, no `budgets.status` transition, no submit/approve/reject UI action
    (§3.5.5, §4.5). Decide up front: port only the **read-only** status badge, or
    treat submit/approve/reject + the audit trail as **net-new scope** (needs a
    `budget_approvals` insert, a `budgets.status` update, and `approved_by` /
    `approved_at` columns — verify they exist before designing the UI).
20. **The API surface is small and fully inventoried.** All 45 PostgREST operations
    plus 5 GoTrue calls are catalogued in §3.5 — use it as the React Query
    checklist. There is **no RPC, Edge Function, Realtime or Storage** usage, so no
    server-side work is required for parity.

---

*End of document. Source of truth remains the Flutter code under `lib/`; when in
doubt, re-read the corresponding Dart file listed in the mapping tables above.*

