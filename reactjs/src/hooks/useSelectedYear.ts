import { useYearStore } from '@/stores/yearStore';

/** Reactive read of the global selected year. */
export function useSelectedYear(): number {
  return useYearStore((s) => s.year);
}
