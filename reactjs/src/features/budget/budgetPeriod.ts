import type { Budget, YearType } from '@/types';

type PeriodSource = Pick<Budget, 'year' | 'year_type'>;

/**
 * Port of the `Budget` getters in `budget/model/budget_model.dart`.
 *
 * A **financial** year runs Apr 1 → Mar 31 of the following calendar year; a
 * **calendar** year runs Jan 1 → Dec 31.
 */
export function periodStart(budget: PeriodSource): Date {
  return budget.year_type === 'financial'
    ? new Date(budget.year, 3, 1) // Apr 1
    : new Date(budget.year, 0, 1); // Jan 1
}

/** Inclusive period end (23:59:59 of the last day). */
export function periodEnd(budget: PeriodSource): Date {
  return budget.year_type === 'financial'
    ? new Date(budget.year + 1, 2, 31, 23, 59, 59) // Mar 31, year+1
    : new Date(budget.year, 11, 31, 23, 59, 59); // Dec 31
}

/** The previous period, used as the baseline for `previous_actual`. */
export function previousPeriod(budget: PeriodSource): { from: Date; to: Date } {
  if (budget.year_type === 'financial') {
    return {
      from: new Date(budget.year - 1, 3, 1),
      to: new Date(budget.year, 2, 31, 23, 59, 59),
    };
  }
  return {
    from: new Date(budget.year - 1, 0, 1),
    to: new Date(budget.year - 1, 11, 31, 23, 59, 59),
  };
}

/** `'FY 2025-26'` for financial years, `'2025'` for calendar years. */
export function yearLabel(budget: PeriodSource): string {
  if (budget.year_type === 'financial') {
    return `FY ${budget.year}-${String(budget.year + 1).slice(-2)}`;
  }
  return String(budget.year);
}

/** `'Apr 2025 – Mar 2026'` / `'Jan 2025 – Dec 2025'`. */
export function dateRange(budget: PeriodSource): string {
  if (budget.year_type === 'financial') {
    return `Apr ${budget.year} – Mar ${budget.year + 1}`;
  }
  return `Jan ${budget.year} – Dec ${budget.year}`;
}

export const YEAR_TYPE_OPTIONS: YearType[] = ['calendar', 'financial'];
