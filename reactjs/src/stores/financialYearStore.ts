import { create } from 'zustand';

/**
 * Port of `FinancialYear` / `financialYearProvider`
 * (`lib/cash_book/ui/widget/financial_yeaer_selector.dart`).
 *
 * A financial year starts in April: `startYear = now.month >= 4 ? now.year : now.year - 1`.
 */
export interface FinancialYear {
  startYear: number;
  endYear: number;
}

export function makeFinancialYear(startYear: number): FinancialYear {
  return { startYear, endYear: startYear + 1 };
}

export function formatFinancialYear(fy: FinancialYear): string {
  return `${fy.startYear}–${fy.endYear}`;
}

/** The selector window is `2022 … 2028` in the Flutter code. */
const FY_WINDOW = { first: 2022, count: 7 } as const;

export function financialYearOptions(): FinancialYear[] {
  return Array.from({ length: FY_WINDOW.count }, (_, i) =>
    makeFinancialYear(FY_WINDOW.first + i),
  );
}

interface FinancialYearState {
  financialYear: FinancialYear;
  setStartYear: (startYear: number) => void;
}

function defaultFinancialYear(): FinancialYear {
  const now = new Date();
  return makeFinancialYear(now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1);
}

export const useFinancialYearStore = create<FinancialYearState>((set) => ({
  financialYear: defaultFinancialYear(),
  setStartYear: (startYear) => set({ financialYear: makeFinancialYear(startYear) }),
}));
