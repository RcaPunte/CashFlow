import { create } from 'zustand';

/**
 * Global selected year — port of `yearProvider` (`financial_yeaer_selector.dart`),
 * a `StateProvider<int>` defaulting to the current year.
 *
 * Every data query keys on this value (project_docs.md §10 #5), so a missing
 * year filter is a correctness bug.
 */
interface YearState {
  year: number;
  setYear: (year: number) => void;
}

export const useYearStore = create<YearState>((set) => ({
  year: new Date().getFullYear(),
  setYear: (year) => set({ year }),
}));

/** Non-reactive read, for use inside query/mutation functions. */
export const getSelectedYear = () => useYearStore.getState().year;
