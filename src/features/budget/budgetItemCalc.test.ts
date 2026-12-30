import { describe, expect, it } from 'vitest';
import {
  computeBudgetSummary,
  remainingBalance,
  utilizationPercent,
  utilizationTone,
  variance,
} from './budgetItemCalc';
import type { BudgetItem } from '@/types';

function item(partial: Partial<BudgetItem>): BudgetItem {
  return {
    id: 'i1',
    budget_id: 'b1',
    account_id: 'a1',
    budgeted_amount: 0,
    previous_actual: 0,
    ...partial,
  };
}

describe('per-item metrics', () => {
  it('computes utilisation, remaining and variance', () => {
    const subject = item({ budgeted_amount: 1_000, actual_expense: 250 });
    expect(utilizationPercent(subject)).toBe(25);
    expect(remainingBalance(subject)).toBe(750);
    expect(variance(subject)).toBe(-750);
  });

  it('avoids dividing by zero', () => {
    expect(utilizationPercent(item({ budgeted_amount: 0, actual_expense: 100 }))).toBe(0);
  });
});

describe('computeBudgetSummary', () => {
  it('totals budgeted / previous / actual and derives the rest', () => {
    const summary = computeBudgetSummary([
      item({ budgeted_amount: 1_000, previous_actual: 800, actual_income: 100, actual_expense: 400 }),
      item({ budgeted_amount: 500, previous_actual: 200, actual_income: 0, actual_expense: 700 }),
    ]);

    expect(summary).toEqual({
      totalBudgeted: 1_500,
      totalActualIncome: 100,
      totalActualExpense: 1_100,
      totalPrevious: 1_000,
      variance: -400,
      utilizationPercent: 73.33,
      remainingBalance: 400,
    });
  });

  it('handles an empty item list', () => {
    expect(computeBudgetSummary([])).toEqual({
      totalBudgeted: 0,
      totalActualIncome: 0,
      totalActualExpense: 0,
      totalPrevious: 0,
      variance: 0,
      utilizationPercent: 0,
      remainingBalance: 0,
    });
  });
});

describe('utilizationTone', () => {
  it('maps utilisation to a badge tone', () => {
    expect(utilizationTone(50)).toBe('success');
    expect(utilizationTone(80)).toBe('warning');
    expect(utilizationTone(100)).toBe('destructive');
  });
});
