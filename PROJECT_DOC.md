# CashFlow — Application Design Document

> **Focus:** App functionality, user flows, and business logic.  
> Framework/technology details omitted — see code comments and `pubspec.yaml` for the tech stack.

---

## 1. App Overview

**CashFlow** is a double-entry bookkeeping application designed for NGOs, societies, and small organizations. It provides four core capabilities:

| Module | Purpose |
|---|---|
| **Cash Book** | Record daily debit/credit entries, view yearly dashboards with KPIs and charts |
| **Ledger** | View account-level ledgers with opening balances and period-based running totals |
| **Accounts** | Manage a hierarchical chart of accounts (parent/child), scoped by financial year |
| **Budget** | Create multi-type budgets with approval workflows, track actual-vs-budget variance |

### Core Domain Concepts

- **Debit** = Money received (income / receipts)
- **Credit** = Money spent (expenses)
- **Entries** are the fundamental record — each has a date, amount, type (debit/credit), and an account
- **Opening Balance** = A user-set starting balance for a given year, from which all running balances derive

---

## 2. Screen Map & Navigation Flow

```
┌─────────────────────────────────────────────────────────────────┐
│                         LOGIN SCREEN                             │
│  Email + Password → Auth → Redirect to Dashboard                 │
│  "Create Account" link → Sign Up Screen                          │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                    DASHBOARD (Tab Shell)                         │
│                                                                  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌──────────┐        │
│  │ Cashbook │  │  Ledger  │  │ Accounts │  │  Budget  │        │
│  └─────┬────┘  └────┬─────┘  └────┬─────┘  └────┬─────┘        │
└────────┼────────────┼─────────────┼─────────────┼───────────────┘
         │            │             │             │
         ▼            ▼             ▼             ▼
```

### Tab 1: Cashbook Tab
```
CashbookDashboard
  ├── Year selector (top-right)
  ├── KPI Summary Cards (Opening Balance, Income, Expenses, Net Balance)
  ├── Annual Overview Chart (bar/line chart — receipts, expenses, balance by month)
  ├── Quick Actions
  │     ├── "New Entry"    → AddEntryScreen (create)
  │     ├── "Cashbook"     → CashbookScreen (filterable entry list)
  │     └── "Reports"      → MonthlyLedgerListScreen (month-by-month reports)
  │
  └── CashbookScreen (entry list)
        ├── Filter bar (type, date range, search, sort)
        ├── Entry rows → tap to edit → AddEntryScreen (edit mode)
        └── Monthly totals summary at bottom

  AddEntryScreen (create / edit)
        ├── Receipt / Expense segmented control
        ├── Amount (₹)
        ├── Account picker (hierarchical: parent → sub-account)
        ├── Date picker (with previous-date warning)
        ├── Description (optional)
        ├── Save → confirmation dialog → saves & refreshes
        └── Delete (edit mode only, with confirmation)
```

### Tab 2: Ledger Tab
```
LedgerScreen
  ├── Account selector dropdown (All Accounts or specific parent account)
  ├── Date range selector (From Year / To Year)
  ├── Opening Balance display (sum of all entries before selected period)
  ├── Ledger entries list (grouped by account)
  │     ├── Each row: date, description, debit amount, credit amount
  │     └── Tap → LedgerDetailPage (full entry details)
  └── PDF Export button
```

### Tab 3: Accounts Tab
```
AccountsPage
  ├── Year selector
  ├── Account tree (hierarchical, expandable/collapsible)
  │     ├── Parent accounts at top level
  │     └── Child accounts nested under parents
  ├── Tap account → AccountEditScreen
  ├── "Add Account" button → AccountAddScreen
  │     ├── Account name, type (debit/credit/both), description
  │     ├── Parent account selector (optional, for sub-accounts)
  │     ├── Limit amount + period (optional: monthly/quarterly/annual)
  │     └── Year auto-set from selector
  └── Export to Excel button
```

### Tab 4: Budget Tab
```
BudgetListScreen
  ├── Budget list (cards showing name, year, type, status badge, totals)
  ├── "Add Budget" button → BudgetAddEditScreen
  └── Tap budget → BudgetDetailScreen

  BudgetAddEditScreen (create / edit)
        ├── Name, Year, Year Type (Calendar / Financial)
        ├── Budget Type (Annual / Supplementary / Emergency / Revised)
        ├── Status (Draft / Submitted / Approved / Rejected)
        ├── Account scope (org-wide or specific account/department)
        ├── Notes
        ├── Budget items table
        │     ├── Per-account rows with: account name, budgeted amount, previous year actual
        │     ├── Add individual items via account picker + amount
        │     └── Save items
        └── Approval actions (Submit / Approve / Reject) with comments

  BudgetDetailScreen
        ├── Budget header (name, year, type, status badge)
        ├── KPI summary cards (Total Budgeted, Actual Income, Actual Expense, Variance, Utilization %)
        ├── Items table (account, budgeted amount, actual income, actual expense, variance)
        ├── Approval history timeline
        ├── Edit opening balance
        ├── Edit budget → BudgetAddEditScreen
        ├── Delete budget (cascades to items + approvals)
        └── Export (PDF / Excel)
```

---

## 3. Module Workflows

### 3a. Cash Book

#### Dashboard View
The dashboard shows a yearly summary for the selected year:

1. **KPI Cards** — Computed by iterating all 12 months:
   - **Opening Balance** = manually-set year opening balance + sum of all entries from Jan 1 to month start (for January, this is just the manual opening balance)
   - **New Income** = sum of all "debit" (receipt) entries across the year
   - **Total Income** = Opening Balance + New Income
   - **Expenses** = sum of all "credit" entries across the year
   - **Net Balance** = Total Income − Expenses

2. **Annual Chart** — Bar/line chart showing monthly receipts, expenses, and closing balances for each month of the year.

3. **Quick Actions** — Three shortcut buttons to create a new entry, view the full cashbook list, or go to monthly reports.

#### Entry List (CashbookScreen)
- Displays all entries for the selected year in reverse chronological order (newest first)
- **Filtering** (client-side):
  - By type: All / Receipts (debit) / Expenses (credit)
  - By date range: from / to dates
  - By search: matches description or amount
- **Sorting**: date (asc/desc), amount (asc/desc), description (asc/desc)
- Monthly totals shown at the bottom (receipts + expenses per month)
- Tap any entry to edit; pull/button to refresh

#### Add / Edit Entry
1. Select type: **Receipt** (green) or **Expense** (red) via segmented control
2. Enter amount (₹)
3. Pick an account via hierarchical picker:
   - First wheel: parent accounts (top-level)
   - If the selected parent has children, a second wheel appears for sub-accounts
   - Selection displays as "Parent › Child"
4. Pick a date (with a warning if the date is in a previous month — requires confirmation)
5. Optional description
6. "Save Entry" → confirmation dialog showing all details → saves to database → refreshes lists
7. In edit mode: delete button (with confirmation dialog) in the nav bar

**Business rules:**
- If type is "Receipt", the database value is `debit`
- If type is "Expense", the database value is `credit`
- Amount must be a positive number
- An account must be selected

#### Monthly Reports
- List of all 12 months for the selected year
- Each month card shows: opening balance, receipts, expenses, closing balance
- Tap a month to see detailed breakdown by account (receipts by account, expenses by account)
- PDF export available for monthly reports

---

### 3b. Ledger

#### Ledger View
The ledger provides a period-based view of all entries grouped by account:

1. **Account Selection** — Dropdown with:
   - "All Accounts" (default, shows everything)
   - Each top-level (parent) account
   - Selecting a parent account also includes all its direct children

2. **Date Range** — From Year and To Year selectors (default: current year, current month)

3. **Opening Balance** — Calculated as:
   - Sum of all entries with `date < from_date`
   - Debit entries add to balance, credit entries subtract
   - Displayed at the top of the ledger

4. **Ledger Entries** — All entries within the date range:
   - Grouped by account name
   - Each row shows: date, description, debit amount (green), credit amount (red)
   - Running balance can be computed from opening balance + entries

5. **Ledger Detail Page** — Single entry view with all fields

6. **PDF Export** — Generates a formatted PDF of the current ledger view

**Business rules:**
- Child accounts are fetched only 1 level deep (direct children of the selected parent)
- Opening balance computation does NOT include entries on or after the `from` date

---

### 3c. Accounts (Chart of Accounts)

#### Account Management
Accounts form a **hierarchical tree** and are **scoped by year**:

1. **Account Types:**
   - `debit` — typically asset/income accounts (receive money)
   - `credit` — typically liability/expense accounts (spend money)
   - `both` — can handle either
   - `custom` — user-defined type

2. **Hierarchy:**
   - Parent accounts (root level, `parent_account_id` is null)
   - Child accounts (linked to a parent via `parent_account_id`)
   - The tree view shows parents first, then children, sorted alphabetically within each level

3. **Year Scoping:**
   - Each year has its own set of accounts
   - Switching the year selector loads a different set of accounts (filtered by `year` column)
   - Default year is the current calendar year

4. **Account Limits (optional):**
   - Set a `limit_amount` and `limit_period` (monthly/quarterly/annually)
   - This enables budget-like tracking per account

5. **CRUD Operations:**
   - **Create:** Name, type, optional parent, optional limit, year (auto-set)
   - **Edit:** All fields editable
   - **Delete:** Removes account (cascading effects on entries should be handled by DB constraints)

6. **Export:** Excel export of all accounts for the selected year

---

### 3d. Budget

#### Budget Concepts

Budgets support **four types** and an **approval workflow**:

| Budget Type | Use Case |
|---|---|
| **Annual** | Standard yearly budget |
| **Supplementary** | Additional budget allocation mid-year |
| **Emergency** | Unplanned/emergency fund allocation |
| **Revised** | Updated/replacement budget |

| Status | Meaning |
|---|---|
| **Draft** | Being prepared, not yet submitted |
| **Submitted** | Awaiting committee/management review |
| **Approved** | Formally approved |
| **Rejected** | Returned for revision |

#### Year Types
- **Calendar Year** — Jan 1 to Dec 31
- **Financial Year** — Apr 1 to Mar 31 (e.g., FY 2025-26)

The budget's `periodStart` and `periodEnd` are computed from these settings and used to fetch actuals from the entries table.

#### Budget Items
Each budget contains line items linking accounts to budgeted amounts:

- Each item has: account, budgeted amount, previous year actual (frozen snapshot), computed actuals (income + expense)
- Items can be added one-by-one or managed as a full list
- Previous year actuals are fetched from the entries table for the prior period and frozen at save time

#### Actual-vs-Budget Computation
When viewing a budget:
1. All entries are queried for the budget's date range (`periodStart` to `periodEnd`)
2. Entries are aggregated by account, separated into income (debit) and expense (credit)
3. Each budget item gets `actualIncome` and `actualExpense` attached
4. **Variance** = actual expense − budgeted amount
5. **Utilization %** = (actual expense / budgeted amount) × 100

#### Budget Summary KPIs
- **Total Budgeted** — sum of all item budgeted amounts
- **Total Actual Income** — sum of all actual income (debit entries in period)
- **Total Actual Expense** — sum of all actual expenses (credit entries in period)
- **Total Previous** — sum of all previous year actuals (for comparison)
- **Variance** — actual expense minus total budgeted
- **Remaining Balance** — total budgeted minus actual expense

#### Budget Scope
- **Org-wide budget** — `account_id` is null, covers all accounts
- **Department/account-specific budget** — linked to a specific account via `account_id`

#### Approval Workflow
1. Budget is created in **Draft** status
2. User clicks **Submit** → status changes to **Submitted**, audit trail entry created
3. Approver clicks **Approve** or **Reject** → status updates, audit trail entry with optional comment created
4. Audit trail (`budget_approvals` table) records: who, what action, when, and any comments

#### Export
- **PDF** — Formatted budget report with header, items table, summary
- **Excel** — Spreadsheet export of budget items with actuals

---

## 4. Domain Model (Entities)

### Entry
| Field | Type | Description |
|---|---|---|
| id | UUID | Unique identifier |
| date | DateTime | Date of the transaction |
| amount | double | Monetary amount (always positive) |
| type | string | `debit` (receipt/income) or `credit` (expense) |
| account_id | UUID | Foreign key to the account |
| description | string? | Optional note |
| user_id | UUID | Owning user (for RLS) |

### Account
| Field | Type | Description |
|---|---|---|
| id | UUID | Unique identifier |
| name | string | Display name |
| account_type | string | `debit`, `credit`, `both`, `custom` |
| parent_account_id | UUID? | Parent account (null = root level) |
| year | int | Financial year this account belongs to |
| description | string? | Optional description |
| limit_amount | double? | Optional spending/income limit |
| limit_period | string? | `monthly`, `quarterly`, `annually` |
| user_id | UUID | Owning user |

### Opening Balance
| Field | Type | Description |
|---|---|---|
| year | int | The year |
| amount | double | Manual opening balance for the year |

(Only one opening balance per year per user.)

### Budget
| Field | Type | Description |
|---|---|---|
| id | UUID | Unique identifier |
| name | string | Budget name |
| year | int | Budget year |
| year_type | string | `calendar` or `financial` |
| type | string | `annual`, `supplementary`, `emergency`, `revised` |
| status | string | `draft`, `submitted`, `approved`, `rejected` |
| account_id | UUID? | Null = org-wide; set = scoped to one account |
| opening_balance | double? | Manual opening balance for the budget period |
| notes | string? | Optional notes |
| approved_by | string? | Name/ID of approver |
| approved_at | DateTime? | When approval was given |
| user_id | UUID | Owning user |

### Budget Item
| Field | Type | Description |
|---|---|---|
| id | UUID | Unique identifier |
| budget_id | UUID | Parent budget |
| account_id | UUID | The account this line item tracks |
| budgeted_amount | double | Planned amount |
| previous_actual | double | Frozen snapshot of prior year actuals |
| actual_income* | double | Computed: sum of debit entries in period |
| actual_expense* | double | Computed: sum of credit entries in period |

*\* Computed fields, not stored in the database.*

### Budget Approval (Audit Trail)
| Field | Type | Description |
|---|---|---|
| id | UUID | Unique identifier |
| budget_id | UUID | Parent budget |
| action | string | `submitted`, `approved`, `rejected`, `revised` |
| user_id | UUID | Who performed the action |
| comment | string? | Optional comment |
| created_at | DateTime | When the action occurred |

---

## 5. Year & Period Handling

### Year Selector
- A dropdown/selector appears throughout the app (Cashbook, Accounts, Ledger)
- Defaults to the current calendar year
- Changing the year refreshes all dependent data (entries, accounts, monthly summaries)

### Budget Periods
- **Calendar Year budget:** Jan 1, YYYY → Dec 31, YYYY
- **Financial Year budget:** Apr 1, YYYY → Mar 31, YYYY+1
- Previous period is automatically computed (e.g., for FY 2025-26, previous is Apr 1, 2024 → Mar 31, 2025)
- These periods drive the actuals query (entries within the period dates)

### Opening Balance Computation
For any given start date:
1. Start with the **manual year opening balance** (from `opening_balances` table)
2. Add all debit entries before the start date
3. Subtract all credit entries before the start date
4. Result = opening balance for the period

For month-by-month computation:
- January: opening balance = manual year opening (+ entries before Jan 1, which should be none within the year)
- February: opening balance = Jan opening + Jan net (receipts − expenses)
- ...and so on

---

## 6. Export Capabilities

| Module | Export Format | Content |
|---|---|---|
| Cash Book (Monthly) | PDF | Monthly report with opening/closing balances, receipts/expenses by account |
| Ledger | PDF | Formatted ledger with all entries, running balances, account groupings |
| Budget | PDF | Budget report with header, items table, summary KPIs |
| Budget | Excel | Spreadsheet of budget items with amounts and actuals |
| Accounts | Excel | List of all accounts for the selected year |

---

## 7. Key Business Rules

1. **Debit/Credit Convention:**
   - Debit (receipt) = money coming in (income)
   - Credit (expense) = money going out (spending)

2. **Entry Validation:**
   - Amount must be positive ( > 0)
   - An account must always be selected
   - Date cannot be in the future (max date = today)
   - Entries with a date in a previous month trigger a confirmation warning

3. **Account Hierarchy:**
   - Accounts can have at most one parent
   - Root-level accounts have no parent
   - When selecting an account for an entry, both a parent and sub-account can be chosen (the sub-account is actually what gets stored)

4. **Year Scoping:**
   - Accounts are scoped to a specific year (each year has independent accounts)
   - Entries belong to a year based on their date
   - Opening balances are per-year

5. **Budget Actuals:**
   - Computed dynamically from entries within the budget's date range
   - Income actuals = sum of debit entries for the budget item's account
   - Expense actuals = sum of credit entries for the budget item's account
   - Previous year actuals are frozen at save time (not re-computed)

6. **Approval Workflow:**
   - Only Draft budgets can be submitted
   - Only Submitted budgets can be approved or rejected
   - All status changes are logged in the approval audit trail

7. **Cascade Delete:**
   - Deleting a budget automatically deletes all its items and approval records

8. **User Isolation:**
   - All data is scoped to the authenticated user
   - RLS policies enforce this at the database level

---

## 8. User Authentication Flow

1. **Login Screen:**
   - User enters email and password
   - On success → redirected to Dashboard
   - On failure → error message displayed
   - "Create Account" link → Sign Up Screen

2. **Sign Up Screen:**
   - User enters email, password, confirm password
   - On success → auto-login → redirected to Dashboard

3. **Session Persistence:**
   - Auth session is maintained by Supabase
   - App checks auth state on launch
   - If not signed in → redirected to Login
   - If signed in and trying to access Login/SignUp → redirected to Dashboard

4. **Logout:**
   - Available from the user profile button (in the Cashbook nav bar)
   - Clears session → redirected to Login

---

## 9. Data Relationships Diagram

```
┌─────────────────┐       ┌──────────────────┐
│   auth.users    │       │  opening_balances │
│  (Supabase)     │       │  - year           │
│  - id (UUID)    │       │  - amount         │
└────────┬────────┘       │  - user_id ───────┼──────────┐
         │                └──────────────────┘          │
         │                                              │
         ├──────────────────────────────────────────────┤
         │                                              │
         ▼                                              ▼
┌─────────────────┐       ┌──────────────────┐
│    accounts     │       │     entries      │
│  - id (UUID)    │◄──────│  - account_id    │
│  - name         │       │  - date          │
│  - account_type │       │  - amount        │
│  - parent_id ───┼──┐    │  - type          │
│  - year         │  │    │  - description   │
│  - user_id      │  │    │  - user_id       │
└────────┬────────┘  │    └──────────────────┘
         │           │
         │           │    ┌──────────────────┐
         │           │    │     budgets      │
         │           │    │  - id (UUID)     │
         │           ├───►│  - account_id    │ (optional scope)
         │           │    │  - name          │
         │           │    │  - year          │
         │           │    │  - year_type     │
         │           │    │  - type          │
         │           │    │  - status        │
         │           │    │  - user_id       │
         │           │    └────────┬─────────┘
         │           │             │
         │           │    ┌────────▼─────────┐
         │           │    │  budget_items    │
         │           ├───►│  - budget_id     │
         │           │    │  - account_id    │
         │           │    │  - budgeted_amt  │
         │           │    │  - previous_act  │
         │           │    └──────────────────┘
         │           │
         │           │    ┌──────────────────┐
         │           │    │ budget_approvals │
         │           │    │  - budget_id     │
         │           │    │  - action        │
         │           │    │  - user_id       │
         │           │    │  - comment       │
         │           │    │  - created_at    │
         │           │    └──────────────────┘
         │           │
         │           │    Self-referential:
         └───────────┘    parent_account_id → accounts.id
```

---

## 10. Summary of Export Formats

| Export | Trigger | File Type | Contents |
|---|---|---|---|
| Cashbook Monthly Report | Monthly report screen | PDF | Header, opening/closing balances, receipts/expenses table by account |
| Ledger | Ledger screen | PDF | Account-wise entries, running totals, date range |
| Budget Report | Budget detail screen | PDF | Budget header, items table with actuals, variance summary |
| Budget Spreadsheet | Budget detail screen | Excel (.xlsx) | Budget items as rows with budgeted/actual/variance columns |
| Accounts Export | Account list screen | Excel (.xlsx) | All accounts with type, parent, limit info |