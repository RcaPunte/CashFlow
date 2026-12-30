import { round2 } from '@/lib/utils';
import type { BudgetItem, BudgetSummary } from '@/types';

/**
 * Port of `budget/model/budget_item_model.dart` getters:
 *   actualAmount      = actual_expense (debit is income, credit is expense)
 *   utilizationPercent = actualExpense / budgeted * 100
 *   remainingBalance  = budgeted - actualExpense
 *   variance          = actualExpense - budgeted
 */
export function actualAmount(item: Pick<BudgetItem, 'actual_expense'>): number {
  return item.actual_expense ?? 0;
}

export function utilizationPercent(item: Pick<BudgetItem, 'budgeted_amount' | 'actual_expense'>): number {
  if (!item.budgeted_amount) return 0;
  return round2((actualAmount(item) / item.budgeted_amount) * 100);
}

export function remainingBalance(item: Pick<BudgetItem, 'budgeted_amount' | 'actual_expense'>): number {
  return round2(item.budgeted_amount - actualAmount(item));
}

export function variance(item: Pick<BudgetItem, 'budgeted_amount' | 'actual_expense'>): number {
  return round2(actualAmount(item) - item.budgeted_amount);
}

/** Aggregate totals across every budget item (`BudgetSummary`). */
export function computeBudgetSummary(items: readonly BudgetItem[]): BudgetSummary {
  let totalBudgeted = 0;
  let totalActualIncome = 0;
  let totalActualExpense = 0;
  let totalPrevious = 0;

  for (const item of items) {
    totalBudgeted += item.budgeted_amount ?? 0;
    totalActualIncome += item.actual_income ?? 0;
    totalActualExpense += item.actual_expense ?? 0;
    totalPrevious += item.previous_actual ?? 0;
  }

  return {
    totalBudgeted: round2(totalBudgeted),
    totalActualIncome: round2(totalActualIncome),
    totalActualExpense: round2(totalActualExpense),
    totalPrevious: round2(totalPrevious),
    variance: round2(totalActualExpense - totalBudgeted),
    utilizationPercent: totalBudgeted > 0 ? round2((totalActualExpense / totalBudgeted) * 100) : 0,
    remainingBalance: round2(totalBudgeted - totalActualExpense),
  };
}

/** Tailwind badge variant for a utilisation level (≥100% over, ≥80% near). */
export function utilizationTone(percent: number): 'success' | 'warning' | 'destructive' {
  if (percent >= 100) return 'destructive';
  if (percent >= 80) return 'warning';
  return 'success';
}
