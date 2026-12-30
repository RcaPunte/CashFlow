import { describe, expect, it } from 'vitest';
import { dateRange, periodEnd, periodStart, previousPeriod, yearLabel } from './budgetPeriod';

describe('periodStart / periodEnd', () => {
  it('calendar year runs Jan 1 → Dec 31', () => {
    const budget = { year: 2025, year_type: 'calendar' as const };
    expect(periodStart(budget)).toEqual(new Date(2025, 0, 1));
    expect(periodEnd(budget)).toEqual(new Date(2025, 11, 31, 23, 59, 59));
  });

  it('financial year runs Apr 1 → Mar 31 of the next year', () => {
    const budget = { year: 2025, year_type: 'financial' as const };
    expect(periodStart(budget)).toEqual(new Date(2025, 3, 1));
    expect(periodEnd(budget)).toEqual(new Date(2026, 2, 31, 23, 59, 59));
  });
});

describe('previousPeriod', () => {
  it('calendar: the previous calendar year', () => {
    const { from, to } = previousPeriod({ year: 2025, year_type: 'calendar' });
    expect(from).toEqual(new Date(2024, 0, 1));
    expect(to).toEqual(new Date(2024, 11, 31, 23, 59, 59));
  });

  it('financial: Apr of year-1 through Mar of year', () => {
    const { from, to } = previousPeriod({ year: 2025, year_type: 'financial' });
    expect(from).toEqual(new Date(2024, 3, 1));
    expect(to).toEqual(new Date(2025, 2, 31, 23, 59, 59));
  });
});

describe('yearLabel / dateRange', () => {
  it('labels financial years with the FY prefix and two-digit end year', () => {
    expect(yearLabel({ year: 2025, year_type: 'financial' })).toBe('FY 2025-26');
    expect(dateRange({ year: 2025, year_type: 'financial' })).toBe('Apr 2025 – Mar 2026');
  });

  it('labels calendar years plainly', () => {
    expect(yearLabel({ year: 2025, year_type: 'calendar' })).toBe('2025');
    expect(dateRange({ year: 2025, year_type: 'calendar' })).toBe('Jan 2025 – Dec 2025');
  });
});
