import type { QueryClient } from '@tanstack/react-query';

/**
 * React Query keys — the direct analog of the Flutter provider names, mapped in
 * project_docs.md §3.5.4. Every data query includes the global `year` so changing
 * the year re-fetches.
 */
export const qk = {
  entries: (year: number) => ['entries', year] as const,
  groupedEntries: (year: number) => ['grouped-entries', year] as const,
  monthlyTotals: (year: number) => ['monthly-totals', year] as const,
  openingBalance: (year: number) => ['opening-balance', year] as const,
  accountTotals: (year: number) => ['account-totals', year] as const,
  monthlySummary: (year: number, month: number) => ['monthly-summary', year, month] as const,
  annualChart: (year: number) => ['annual-chart', year] as const,
  accounts: (year: number) => ['accounts', year] as const,
  accountsAll: () => ['accounts', 'all'] as const,
  budgets: (year?: number) => (year == null ? (['budgets'] as const) : (['budgets', year] as const)),
  budget: (id: string) => ['budget', id] as const,
  budgetItems: (budgetId: string) => ['budget-items', budgetId] as const,
  budgetApprovals: (budgetId: string) => ['budget-approvals', budgetId] as const,
  profile: (userId: string) => ['profile', userId] as const,
} as const;

/**
 * Invalidate everything derived from `entries` — the React equivalent of the
 * `ref.invalidate(...)` chain the Flutter app runs after every entry mutation
 * (E3/E4/E5/E7/E16 in project_docs.md §3.5.4).
 */
export function invalidateEntryData(client: QueryClient, year: number): void {
  void client.invalidateQueries({ queryKey: ['entries', year] });
  void client.invalidateQueries({ queryKey: ['grouped-entries', year] });
  void client.invalidateQueries({ queryKey: ['monthly-totals', year] });
  void client.invalidateQueries({ queryKey: ['account-totals', year] });
  void client.invalidateQueries({ queryKey: ['monthly-summary', year] });
  void client.invalidateQueries({ queryKey: ['annual-chart', year] });
}

/** Invalidate account lists and the per-account rollups (A9–A13). */
export function invalidateAccountData(client: QueryClient, year: number): void {
  void client.invalidateQueries({ queryKey: ['accounts'] });
  void client.invalidateQueries({ queryKey: ['account-totals', year] });
}

/** Invalidate budget lists/details plus the previous-year actual inputs. */
export function invalidateBudgetData(client: QueryClient, budgetId?: string): void {
  void client.invalidateQueries({ queryKey: ['budgets'] });
  if (budgetId) {
    void client.invalidateQueries({ queryKey: ['budget', budgetId] });
    void client.invalidateQueries({ queryKey: ['budget-items', budgetId] });
    void client.invalidateQueries({ queryKey: ['budget-approvals', budgetId] });
  }
}

/** Invalidate the year opening balance (O1 + the new write path). */
export function invalidateOpeningBalance(client: QueryClient, year: number): void {
  void client.invalidateQueries({ queryKey: ['opening-balance', year] });
  void client.invalidateQueries({ queryKey: ['monthly-summary', year] });
  void client.invalidateQueries({ queryKey: ['monthly-totals', year] });
  void client.invalidateQueries({ queryKey: ['annual-chart', year] });
}
