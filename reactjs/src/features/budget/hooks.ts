import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { invalidateBudgetData, qk } from '@/lib/queryKeys';
import { toast, toastError } from '@/stores/toastStore';
import {
  addOrUpdateBudgetItem,
  createBudget,
  deleteBudget,
  deleteBudgetItem,
  fetchBudget,
  fetchBudgetApprovals,
  fetchBudgets,
  fetchBudgetItemsWithActuals,
  fetchPreviousYearActuals,
  saveBudgetItems,
  transitionBudget,
  updateBudget,
  type TransitionBudgetInput,
} from './api';
import { computeBudgetSummary } from './budgetItemCalc';
import type { Budget, BudgetInput, BudgetItemInput } from '@/types';

/** B1 — budget list, optionally for one year (the screen shows all years). */
export function useBudgets(year?: number) {
  return useQuery({
    queryKey: qk.budgets(year),
    queryFn: () => fetchBudgets(year),
  });
}

/** B2 — one budget. */
export function useBudget(id: string | undefined) {
  return useQuery({
    queryKey: qk.budget(id as string),
    queryFn: () => fetchBudget(id as string),
    enabled: Boolean(id),
  });
}

/** I1 + E13 — items with their actual income/expense for the budget period. */
export function useBudgetItems(budget: Budget | null | undefined) {
  return useQuery({
    queryKey: qk.budgetItems(budget?.id as string),
    queryFn: () => fetchBudgetItemsWithActuals(budget as Budget),
    enabled: Boolean(budget?.id),
  });
}

/** E14 — previous-period actuals per account (frozen into `previous_actual` on save). */
export function usePreviousYearActuals(budget: Budget | null | undefined) {
  return useQuery({
    queryKey: ['budget-previous-actuals', budget?.id],
    queryFn: () => fetchPreviousYearActuals(budget as Budget),
    enabled: Boolean(budget?.id),
  });
}

/** **Feature B** — the approval audit trail for a budget. */
export function useBudgetApprovals(budgetId: string | undefined) {
  return useQuery({
    queryKey: qk.budgetApprovals(budgetId as string),
    queryFn: () => fetchBudgetApprovals(budgetId as string),
    enabled: Boolean(budgetId),
  });
}

/** Derived summary + per-item metrics for the detail screen. */
export function useBudgetSummary(items: Parameters<typeof computeBudgetSummary>[0]) {
  return computeBudgetSummary(items);
}

export function useCreateBudget() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: BudgetInput) => createBudget(input),
    onSuccess: (budget) => {
      invalidateBudgetData(client, budget.id);
      toast({ title: 'Budget created', description: budget.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not create budget', (error as Error).message),
  });
}

export function useUpdateBudget() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: BudgetInput }) => updateBudget(id, input),
    onSuccess: (budget) => {
      invalidateBudgetData(client, budget.id);
      toast({ title: 'Budget updated', description: budget.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not update budget', (error as Error).message),
  });
}

export function useDeleteBudget() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteBudget(id),
    onSuccess: () => {
      invalidateBudgetData(client);
      toast({ title: 'Budget deleted', variant: 'success' });
    },
    onError: (error) => toastError('Could not delete budget', (error as Error).message),
  });
}

export function useSaveBudgetItems() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      budgetId,
      items,
      previousActuals,
    }: {
      budgetId: string;
      items: BudgetItemInput[];
      previousActuals: Record<string, number>;
    }) => saveBudgetItems(budgetId, items, previousActuals),
    onSuccess: (_data, variables) => {
      invalidateBudgetData(client, variables.budgetId);
      toast({ title: 'Budget items saved', variant: 'success' });
    },
    onError: (error) => toastError('Could not save budget items', (error as Error).message),
  });
}

export function useAddOrUpdateBudgetItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({
      budgetId,
      item,
      previousActuals,
    }: {
      budgetId: string;
      item: BudgetItemInput;
      previousActuals: Record<string, number>;
    }) => addOrUpdateBudgetItem(budgetId, item, previousActuals),
    onSuccess: (_data, variables) => {
      invalidateBudgetData(client, variables.budgetId);
      toast({ title: 'Budget item saved', variant: 'success' });
    },
    onError: (error) => toastError('Could not save budget item', (error as Error).message),
  });
}

export function useDeleteBudgetItem() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId }: { itemId: string; budgetId: string }) => deleteBudgetItem(itemId),
    onSuccess: (_data, variables) => {
      invalidateBudgetData(client, variables.budgetId);
      toast({ title: 'Budget item removed', variant: 'success' });
    },
    onError: (error) => toastError('Could not remove budget item', (error as Error).message),
  });
}

/**
 * **Feature B** — submit / approve / reject / revise.
 *
 * Each transition writes `budgets.status` (+ `approved_by` / `approved_at`) and
 * appends a row to `budget_approvals` for the audit trail.
 */
export function useTransitionBudget() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: TransitionBudgetInput) => transitionBudget(input),
    onSuccess: (budget, variables) => {
      invalidateBudgetData(client, budget.id);
      toast({
        title: `Budget ${variables.action}`,
        description: `“${budget.name}” is now ${budget.status}.`,
        variant: variables.action === 'rejected' ? 'default' : 'success',
      });
    },
    onError: (error) => toastError('Could not update the budget status', (error as Error).message),
  });
}
