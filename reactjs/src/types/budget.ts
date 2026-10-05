export type BudgetType = 'annual' | 'supplementary' | 'emergency' | 'revised';
export type YearType = 'calendar' | 'financial';

/** `draft → submitted → approved | rejected → revised` (see `features/budget/status.ts`). */
export type BudgetStatus = 'draft' | 'submitted' | 'approved' | 'rejected';

export interface Budget {
  id: string;
  name: string;
  year: number;
  year_type: YearType;
  type: BudgetType;
  status: BudgetStatus;
  /** NULL = org-wide budget; non-NULL = department/account-specific budget. */
  account_id?: string | null;
  account_name?: string | null;
  notes?: string | null;
  approved_by?: string | null;
  approved_at?: string | null;
  created_at: string;
  user_id: string;
  /** Manual opening balance for this budget period. */
  opening_balance?: number | null;
  /** Joined via `select('*, accounts(id, name)')`. */
  accounts?: { id: string; name: string } | null;
}

export interface BudgetInput {
  name: string;
  year: number;
  year_type: YearType;
  type: BudgetType;
  status: BudgetStatus;
  account_id?: string | null;
  notes?: string | null;
  opening_balance?: number | null;
}

export interface BudgetItem {
  id: string;
  budget_id: string;
  account_id: string;
  budgeted_amount: number;
  previous_actual: number;
  account_name?: string | null;
  account_type?: string | null;
  /** debit totals in the budget period (money in). */
  actual_income?: number | null;
  /** credit totals in the budget period (money out). */
  actual_expense?: number | null;
}

export interface BudgetItemInput {
  account_id: string;
  budgeted_amount: number;
  previous_actual?: number;
}

/** Audit-trail vocabulary written to `budget_approvals.action`. */
export type BudgetApprovalAction = 'submitted' | 'approved' | 'rejected' | 'revised';

export interface BudgetApproval {
  id: string;
  budget_id: string;
  action: BudgetApprovalAction;
  user_id: string;
  comment?: string | null;
  created_at: string;
}

export interface BudgetSummary {
  totalBudgeted: number;
  totalActualIncome: number;
  totalActualExpense: number;
  totalPrevious: number;
  variance: number;
  utilizationPercent: number;
  remainingBalance: number;
}
