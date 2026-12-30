import { create } from 'zustand';
import type { CashbookFilter, EntryType, SortOption } from '@/types';

/**
 * Port of `CashbookFilterNotifier` (`cash_book_filter.dart`).
 *
 * Note the Flutter `copyWith` treats `null` arguments as "keep the current
 * value", so `setFromDate(null)` would be a no-op there. Here the setters are
 * explicit, and `clearFilters` restores the defaults.
 */
export const DEFAULT_CASHBOOK_FILTER: CashbookFilter = {
  sort: 'date_desc',
  type: 'all',
  search: '',
  fromDate: null,
  toDate: null,
};

interface CashbookFilterState extends CashbookFilter {
  setSort: (value: SortOption) => void;
  setType: (value: EntryType | 'all') => void;
  setSearch: (value: string) => void;
  setFromDate: (value: Date | null) => void;
  setToDate: (value: Date | null) => void;
  clearFilters: () => void;
}

export const useCashbookFilterStore = create<CashbookFilterState>((set) => ({
  ...DEFAULT_CASHBOOK_FILTER,
  setSort: (sort) => set({ sort }),
  setType: (type) => set({ type }),
  setSearch: (search) => set({ search }),
  setFromDate: (fromDate) => set({ fromDate }),
  setToDate: (toDate) => set({ toDate }),
  clearFilters: () => set({ ...DEFAULT_CASHBOOK_FILTER }),
}));
