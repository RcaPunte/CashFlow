import { requireUserId, supabase } from '@/lib/supabase';
import { SELECT } from '@/lib/constants';
import { toDateOnly } from '@/lib/date';
import { toNumber, toNumberOrNull } from '@/lib/utils';
import { periodEnd, periodStart, previousPeriod } from './budgetPeriod';
import { ACTION_RESULT_STATUS, nextStatus } from './status';
import type {
  Budget,
  BudgetApproval,
  BudgetApprovalAction,
  BudgetInput,
  BudgetItem,
  BudgetItemInput,
  BudgetStatus,
  BudgetType,
  YearType,
} from '@/types';

export { ACTION_RESULT_STATUS };

const BUDGET_TYPES: BudgetType[] = ['annual', 'supplementary', 'emergency', 'revised'];
const BUDGET_STATUSES: BudgetStatus[] = ['draft', 'submitted', 'approved', 'rejected'];

/** `Budget.fromMap` — tolerates `type`/`budget_type` and `numeric` year values. */
export function normalizeBudget(row: Record<string, unknown>): Budget {
  const rawType = (row.type ?? row.budget_type) as string | null;
  const type = BUDGET_TYPES.includes(rawType as BudgetType) ? (rawType as BudgetType) : 'annual';
  const rawStatus = row.status as string | null;
  const status = BUDGET_STATUSES.includes(rawStatus as BudgetStatus)
    ? (rawStatus as BudgetStatus)
    : 'draft';
  const accounts = row.accounts as { id: string; name: string } | null | undefined;

  return {
    id: String(row.id),
    name: String(row.name ?? ''),
    year: toNumber(row.year),
    year_type: (row.year_type === 'financial' ? 'financial' : 'calendar') as YearType,
    type,
    status,
    account_id: (row.account_id as string | null) ?? null,
    account_name: (row.account_name as string | null) ?? accounts?.name ?? null,
    notes: (row.notes as string | null) ?? null,
    approved_by: (row.approved_by as string | null) ?? null,
    approved_at: (row.approved_at as string | null) ?? null,
    created_at: (row.created_at as string | undefined) ?? new Date().toISOString(),
    user_id: String(row.user_id ?? ''),
    opening_balance: toNumberOrNull(row.opening_balance),
    accounts: accounts ?? null,
  };
}

export function normalizeBudgetItem(row: Record<string, unknown>): BudgetItem {
  const accounts = row.accounts as
    | { id: string; name: string; account_type: string | null; parent_account_id: string | null }
    | null
    | undefined;
  return {
    id: String(row.id),
    budget_id: String(row.budget_id ?? ''),
    account_id: String(row.account_id ?? ''),
    budgeted_amount: toNumber(row.budgeted_amount),
    previous_actual: toNumber(row.previous_actual),
    account_name: (row.account_name as string | null) ?? accounts?.name ?? null,
    account_type: (row.account_type as string | null) ?? accounts?.account_type ?? null,
    actual_income: toNumberOrNull(row.actual_income),
    actual_expense: toNumberOrNull(row.actual_expense),
  };
}

export function normalizeApproval(row: Record<string, unknown>): BudgetApproval {
  return {
    id: String(row.id),
    budget_id: String(row.budget_id ?? ''),
    action: row.action as BudgetApprovalAction,
    user_id: String(row.user_id ?? ''),
    comment: (row.comment as string | null) ?? null,
    created_at: String(row.created_at ?? ''),
  };
}

/** B1 — budgets, newest first, optionally scoped to a year. */
export async function fetchBudgets(year?: number): Promise<Budget[]> {
  let query = supabase.from('budgets').select(SELECT.budgetWithAccount);
  if (year != null) query = query.eq('year', year);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []).map(normalizeBudget);
}

/** B2 — a single budget. */
export async function fetchBudget(id: string): Promise<Budget | null> {
  const { data, error } = await supabase
    .from('budgets')
    .select(SELECT.budgetWithAccount)
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data ? normalizeBudget(data) : null;
}

function toBudgetPayload(input: BudgetInput, userId: string) {
  return {
    user_id: userId,
    name: input.name.trim(),
    year: input.year,
    year_type: input.year_type,
    type: input.type,
    status: input.status,
    account_id: input.account_id || null,
    notes: input.notes?.trim() || null,
    opening_balance: input.opening_balance ?? null,
  };
}

/**
 * B3 — create a budget. `budgets.user_id` is NOT NULL, so a real user id is
 * resolved first instead of the Flutter `?? ''` (project_docs.md §3.5.6 #1).
 */
export async function createBudget(input: BudgetInput): Promise<Budget> {
  const userId = await requireUserId();
  const { data, error } = await supabase
    .from('budgets')
    .insert(toBudgetPayload(input, userId))
    .select(SELECT.budgetWithAccount)
    .single();
  if (error) throw error;
  return normalizeBudget(data);
}

/** B4 — update a budget (also used by the approval transitions). */
export async function updateBudget(
  id: string,
  input: Partial<BudgetInput> & { approved_by?: string | null; approved_at?: string | null },
): Promise<Budget> {
  const userId = await requireUserId();
  const payload: Record<string, unknown> = { user_id: userId };
  if (input.name !== undefined) payload.name = input.name.trim();
  if (input.year !== undefined) payload.year = input.year;
  if (input.year_type !== undefined) payload.year_type = input.year_type;
  if (input.type !== undefined) payload.type = input.type;
  if (input.status !== undefined) payload.status = input.status;
  if (input.account_id !== undefined) payload.account_id = input.account_id || null;
  if (input.notes !== undefined) payload.notes = input.notes?.trim() || null;
  if (input.opening_balance !== undefined) payload.opening_balance = input.opening_balance;
  if (input.approved_by !== undefined) payload.approved_by = input.approved_by;
  if (input.approved_at !== undefined) payload.approved_at = input.approved_at;

  const { data, error } = await supabase
    .from('budgets')
    .update(payload)
    .eq('id', id)
    .select(SELECT.budgetWithAccount)
    .single();
  if (error) throw error;
  return normalizeBudget(data);
}

/**
 * B5 — delete a budget.
 *
 * Order is mandatory: `budget_items` → `budget_approvals` → `budgets`. The app
 * never relies on DB FK cascade (project_docs.md §3.5.3).
 */
export async function deleteBudget(id: string): Promise<void> {
  const { error: itemsError } = await supabase.from('budget_items').delete().eq('budget_id', id);
  if (itemsError) throw itemsError;

  const { error: approvalsError } = await supabase
    .from('budget_approvals')
    .delete()
    .eq('budget_id', id);
  if (approvalsError) throw approvalsError;

  const { error } = await supabase.from('budgets').delete().eq('id', id);
  if (error) throw error;
}

/** I1 — budget items joined with their account. */
export async function fetchBudgetItems(budgetId: string): Promise<BudgetItem[]> {
  const { data, error } = await supabase
    .from('budget_items')
    .select(SELECT.budgetItemWithAccount)
    .eq('budget_id', budgetId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []).map(normalizeBudgetItem);
}

/**
 * `fetchBudgetItemsWithActuals` (project_docs.md §4.5) — load the items, then the
 * `entries` inside `[periodStart, periodEnd]` and attach `actual_income`
 * (debit) / `actual_expense` (credit) per account.
 */
export async function fetchBudgetItemsWithActuals(budget: Budget): Promise<BudgetItem[]> {
  const items = await fetchBudgetItems(budget.id);

  const { data, error } = await supabase
    .from('entries')
    .select('account_id, type, amount')
    .gte('date', toDateOnly(periodStart(budget)))
    .lte('date', toDateOnly(periodEnd(budget)));
  if (error) throw error;

  const actualIncomeByAccount: Record<string, number> = {};
  const actualExpenseByAccount: Record<string, number> = {};

  for (const row of data ?? []) {
    const accountId = row.account_id as string | null;
    if (!accountId) continue;
    const amount = Number(row.amount ?? 0);
    if (row.type === 'debit') {
      actualIncomeByAccount[accountId] = (actualIncomeByAccount[accountId] ?? 0) + amount;
    } else {
      actualExpenseByAccount[accountId] = (actualExpenseByAccount[accountId] ?? 0) + amount;
    }
  }

  return items.map((item) => ({
    ...item,
    actual_income: actualIncomeByAccount[item.account_id] ?? 0,
    actual_expense: actualExpenseByAccount[item.account_id] ?? 0,
  }));
}

/**
 * E14 — previous-period actuals keyed by account.
 *
 * Note the Flutter implementation adds `amt` for **both** types
 * (`budget_repository.dart:156`), so this is a gross flow rather than a net.
 * Reproduced as-is for parity.
 */
export async function fetchPreviousYearActuals(budget: Budget): Promise<Record<string, number>> {
  const prev = previousPeriod(budget);
  const { data, error } = await supabase
    .from('entries')
    .select('account_id, type, amount')
    .gte('date', toDateOnly(prev.from))
    .lte('date', toDateOnly(prev.to));
  if (error) throw error;

  const map: Record<string, number> = {};
  for (const row of data ?? []) {
    const accountId = row.account_id as string | null;
    if (!accountId) continue;
    map[accountId] = (map[accountId] ?? 0) + Number(row.amount ?? 0);
  }
  return map;
}

/**
 * I3/I5 — replace the whole item set for a budget.
 *
 * The Flutter version issues one `insert` per item sequentially (N+1); here it's
 * a single bulk insert (project_docs.md §3.5.6 #5).
 */
export async function saveBudgetItems(
  budgetId: string,
  items: readonly BudgetItemInput[],
  previousActuals: Record<string, number>,
): Promise<void> {
  const { error: deleteError } = await supabase
    .from('budget_items')
    .delete()
    .eq('budget_id', budgetId);
  if (deleteError) throw deleteError;

  if (items.length === 0) return;

  const payload = items.map((item) => ({
    budget_id: budgetId,
    account_id: item.account_id,
    budgeted_amount: item.budgeted_amount,
    previous_actual: previousActuals[item.account_id] ?? 0,
  }));

  const { error } = await supabase.from('budget_items').insert(payload);
  if (error) throw error;
}

/**
 * `addOrUpdateBudgetItem` — I2 select, then I4 update or I3 insert, matching the
 * Flutter "check then write" behaviour for the inline item editor.
 */
export async function addOrUpdateBudgetItem(
  budgetId: string,
  item: BudgetItemInput,
  previousActuals: Record<string, number>,
): Promise<void> {
  const previousActual = previousActuals[item.account_id] ?? item.previous_actual ?? 0;

  const { data: existing, error: selectError } = await supabase
    .from('budget_items')
    .select('id')
    .eq('budget_id', budgetId)
    .eq('account_id', item.account_id)
    .maybeSingle();
  if (selectError) throw selectError;

  if (existing) {
    const { error } = await supabase
      .from('budget_items')
      .update({ budgeted_amount: item.budgeted_amount, previous_actual: previousActual })
      .eq('id', existing.id as string);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from('budget_items').insert({
    budget_id: budgetId,
    account_id: item.account_id,
    budgeted_amount: item.budgeted_amount,
    previous_actual: previousActual,
  });
  if (error) throw error;
}

/** I5 — delete a single budget item. */
export async function deleteBudgetItem(itemId: string): Promise<void> {
  const { error } = await supabase.from('budget_items').delete().eq('id', itemId);
  if (error) throw error;
}

/** I7 — remove the item for one account (`account_edit_screen.dart`). */
export async function removeBudgetItemForAccount(
  budgetId: string,
  accountId: string,
): Promise<void> {
  const { error } = await supabase
    .from('budget_items')
    .delete()
    .eq('budget_id', budgetId)
    .eq('account_id', accountId);
  if (error) throw error;
}

/**
 * **Feature B** — read the approval audit trail.
 *
 * The table + its SELECT policy already exist (project_docs.md §3.5.2 P1, §4.5);
 * nothing in Flutter ever reads it.
 */
export async function fetchBudgetApprovals(budgetId: string): Promise<BudgetApproval[]> {
  const { data, error } = await supabase
    .from('budget_approvals')
    .select('*')
    .eq('budget_id', budgetId)
    .order('created_at', { ascending: true });
  if (error) throw error;
  return (data ?? []).map(normalizeApproval);
}

export interface TransitionBudgetInput {
  budget: Budget;
  action: BudgetApprovalAction;
  /** Required by the UI for rejections, optional otherwise. */
  comment?: string | null;
  /** Written to `budgets.approved_by` — `user_metadata.full_name ?? email`. */
  approverName: string;
}

/**
 * **Feature B** — advance a budget through the approval state machine.
 *
 * Each transition is two writes with no server transaction available:
 *   1. `UPDATE budgets SET status = …, approved_by = …, approved_at = …`
 *   2. `INSERT INTO budget_approvals (budget_id, action, user_id, comment)`
 *
 * If step 2 fails we roll the status back so a status can never advance without
 * an audit record. Both statements are permitted by the table's existing RLS
 * policies, so no server-side work is required.
 */
export async function transitionBudget({
  budget,
  action,
  comment,
  approverName,
}: TransitionBudgetInput): Promise<Budget> {
  const target = nextStatus(budget.status, action);
  if (!target) {
    throw new Error(`A ${budget.status} budget cannot be ${action}.`);
  }

  const userId = await requireUserId();
  const timestamp = new Date().toISOString();

  const updated = await updateBudget(budget.id, {
    status: target,
    ...(action === 'approved' ? { approved_by: approverName, approved_at: timestamp } : {}),
    ...(action === 'revised' ? { approved_by: null, approved_at: null } : {}),
  });

  const { error } = await supabase.from('budget_approvals').insert({
    budget_id: budget.id,
    action,
    user_id: userId,
    comment: comment?.trim() || null,
  });

  if (error) {
    // Best-effort rollback — the status must not move without an audit row.
    try {
      await updateBudget(budget.id, {
        status: budget.status,
        approved_by: budget.approved_by ?? null,
        approved_at: budget.approved_at ?? null,
      });
    } catch {
      // Ignore: the original error is the one worth surfacing.
    }
    throw error;
  }

  return updated;
}



