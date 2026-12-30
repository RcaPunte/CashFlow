import type {
  AccountType,
  BudgetStatus,
  BudgetType,
  EntryType,
  LimitPeriod,
  SortOption,
  YearType,
} from '@/types';

/**
 * The year picker window mirrors `YearSelector._showPicker`:
 * `List.generate(10, (i) => DateTime.now().year - 5 + i)`.
 */
export const YEAR_WINDOW = { past: 5, future: 4 } as const;


export function yearOptions(currentYear = new Date().getFullYear()): number[] {
  const years: number[] = [];
  for (let y = currentYear + YEAR_WINDOW.future; y >= currentYear - YEAR_WINDOW.past; y--) {
    years.push(y);
  }
  return years;
}

/** Account types offered by `account_add_screen.dart` (CupertinoSlidingSegmentedControl). */
export const ACCOUNT_TYPES: readonly AccountType[] = ['custom', 'cash', 'bank'];

export const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  custom: 'Custom',
  cash: 'Cash',
  bank: 'Bank',
};

/** `accounts.limit_period` CHECK constraint (project_docs.md §3.3.1 #6). */
export const LIMIT_PERIODS: readonly LimitPeriod[] = ['monthly', 'yearly', 'weekly'];

export const LIMIT_PERIOD_LABELS: Record<LimitPeriod, string> = {
  monthly: 'Monthly',
  yearly: 'Yearly',
  weekly: 'Weekly',
};

export const ENTRY_TYPES: readonly EntryType[] = ['debit', 'credit'];

/** `debit` = money in (receipt), `credit` = money out (expense). */
export const ENTRY_TYPE_LABELS: Record<EntryType, string> = {
  debit: 'Receipt',
  credit: 'Expense',
};

export const BUDGET_TYPES: readonly BudgetType[] = [
  'annual',
  'supplementary',
  'emergency',
  'revised',
];

export const BUDGET_TYPE_LABELS: Record<BudgetType, string> = {
  annual: 'Annual',
  supplementary: 'Supplementary',
  emergency: 'Emergency',
  revised: 'Revised',
};

export const YEAR_TYPES: readonly YearType[] = ['calendar', 'financial'];

export const YEAR_TYPE_LABELS: Record<YearType, string> = {
  calendar: 'Calendar Year (Jan–Dec)',
  financial: 'Financial Year (Apr–Mar)',
};

/** The status vocabulary enforced by `budget_model.dart` (no DB CHECK). */
export const BUDGET_STATUSES: readonly BudgetStatus[] = [
  'draft',
  'submitted',
  'approved',
  'rejected',
];

export const BUDGET_STATUS_LABELS: Record<BudgetStatus, string> = {
  draft: 'Draft',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
};

/** Cash-book list sort options (mirrors `cash_book_controller.dart`). */
export const SORT_OPTIONS: readonly { value: SortOption; label: string }[] = [
  { value: 'date_desc', label: 'Date (newest first)' },
  { value: 'date_asc', label: 'Date (oldest first)' },
  { value: 'amount_desc', label: 'Amount (high → low)' },
  { value: 'amount_asc', label: 'Amount (low → high)' },
  { value: 'desc_asc', label: 'Description (A → Z)' },
  { value: 'desc_desc', label: 'Description (Z → A)' },
];

/** Import screen file gate (project_docs.md §4.6). */
export const MAX_IMPORT_BYTES = 25 * 1024 * 1024; // 25 MB

export const IMPORT_EXTENSIONS = [
  'csv',
  'tsv',
  'xlsx',
  'xls',
  'ods',
  'numbers',
] as const;

/** Breakpoint the Flutter app used for the tablet/desktop layout. */
export const TABLET_BREAKPOINT = 768;

export const SELECT = {
  entryWithAccountName: '*, accounts(name)',
  entryWithAccount: '*, accounts(*)',
  accountSelect: '*',
  budgetWithAccount: '*, accounts(id, name)',
  budgetItemWithAccount: '*, accounts(id, name, account_type, parent_account_id)',
} as const;
