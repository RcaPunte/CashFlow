import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { useAccounts } from '@/features/accounts/hooks';
import { flattenAccountOptions } from '@/features/accounts/accountTree';
import { BUDGET_TYPES, BUDGET_TYPE_LABELS, YEAR_TYPES, YEAR_TYPE_LABELS } from '@/lib/constants';
import { formatCurrency } from '@/lib/format';
import { useBudget, useBudgetItems, useCreateBudget, usePreviousYearActuals, useSaveBudgetItems, useUpdateBudget } from './hooks';
import { dateRange } from './budgetPeriod';
import type { BudgetInput, BudgetItemInput, BudgetType, YearType } from '@/types';

interface DraftItem {
  account_id: string;
  budgeted_amount: string;
}

/**
 * Port of `budget/ui/budget_add_edit_screen.dart` — header fields plus the item
 * editor (budgeted amounts per account, previous-year actuals frozen on save).
 *
 * New budgets always start as `draft`; the status only moves through the
 * approval workflow on the detail screen (project_docs.md §3.5.5).
 */
export default function BudgetFormPage() {
  const { id } = useParams<{ id: string }>();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const globalYear = useSelectedYear();

  const budgetQuery = useBudget(id);
  const budget = budgetQuery.data ?? undefined;
  const accountsQuery = useAccounts(globalYear);
  const previousActualsQuery = usePreviousYearActuals(budget);

  const createBudget = useCreateBudget();
  const updateBudget = useUpdateBudget();
  const saveItems = useSaveBudgetItems();

  const [name, setName] = React.useState('');
  const [year, setYear] = React.useState<number>(globalYear);
  const [yearType, setYearType] = React.useState<YearType>('calendar');
  const [type, setType] = React.useState<BudgetType>('annual');
  const [accountId, setAccountId] = React.useState('none');
  const [notes, setNotes] = React.useState('');
  const [openingBalance, setOpeningBalance] = React.useState('');
  const [items, setItems] = React.useState<DraftItem[]>([]);
  const [newAccountId, setNewAccountId] = React.useState('');
  const [newAmount, setNewAmount] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [hydrated, setHydrated] = React.useState(false);

  React.useEffect(() => {
    if (hydrated || !budget) return;
    setName(budget.name);
    setYear(budget.year);
    setYearType(budget.year_type);
    setType(budget.type);
    setAccountId(budget.account_id ?? 'none');
    setNotes(budget.notes ?? '');
    setOpeningBalance(budget.opening_balance != null ? String(budget.opening_balance) : '');
    setHydrated(true);
  }, [budget, hydrated]);

  const accountOptions = React.useMemo(
    () => flattenAccountOptions(accountsQuery.data ?? []),
    [accountsQuery.data],
  );
  const previousActuals = previousActualsQuery.data ?? {};
  const budgetItemsQuery = useBudgetItems(budget);
  const [itemsHydrated, setItemsHydrated] = React.useState(false);

  // Prefill the item editor from the saved items (edit mode).
  React.useEffect(() => {
    if (itemsHydrated || !isEdit || !budgetItemsQuery.data) return;
    setItems(
      budgetItemsQuery.data.map((item) => ({
        account_id: item.account_id,
        budgeted_amount: String(item.budgeted_amount),
      })),
    );
    setItemsHydrated(true);
  }, [budgetItemsQuery.data, isEdit, itemsHydrated]);

  const busy = createBudget.isPending || updateBudget.isPending || saveItems.isPending;

  function addItem() {
    setError(null);
    if (!newAccountId) {
      setError('Choose an account to add');
      return;
    }
    if (items.some((item) => item.account_id === newAccountId)) {
      setError('That account is already in the budget');
      return;
    }
    const parsed = Number(newAmount);
    if (newAmount.trim() === '' || !Number.isFinite(parsed) || parsed < 0) {
      setError('Enter a budgeted amount of zero or more');
      return;
    }
    setItems((prev) => [...prev, { account_id: newAccountId, budgeted_amount: String(parsed) }]);
    setNewAccountId('');
    setNewAmount('');
  }

  function updateItemAmount(accountIdToUpdate: string, value: string) {
    setItems((prev) =>
      prev.map((item) =>
        item.account_id === accountIdToUpdate ? { ...item, budgeted_amount: value } : item,
      ),
    );
  }

  function removeItem(accountIdToRemove: string) {
    setItems((prev) => prev.filter((item) => item.account_id !== accountIdToRemove));
  }

  function accountName(accountIdToFind: string): string {
    return (
      accountOptions.find((option) => option.id === accountIdToFind)?.label ?? accountIdToFind
    );
  }

  function buildBudgetInput(): BudgetInput {
    const trimmedName = name.trim();
    if (!trimmedName) throw new Error('Budget name is required');

    const parsedOpening = openingBalance.trim() === '' ? null : Number(openingBalance);
    if (parsedOpening !== null && !Number.isFinite(parsedOpening)) {
      throw new Error('Opening balance must be a number');
    }

    return {
      name: trimmedName,
      year,
      year_type: yearType,
      type,
      // New budgets start as draft; existing budgets keep their current status.
      status: budget?.status ?? 'draft',
      account_id: accountId === 'none' ? null : accountId,
      notes: notes.trim() || null,
      opening_balance: parsedOpening,
    };
  }

  function buildItems(): BudgetItemInput[] {
    return items.map((item) => {
      const parsed = Number(item.budgeted_amount);
      if (!Number.isFinite(parsed) || parsed < 0) {
        throw new Error(`Budgeted amount for "${accountName(item.account_id)}" is invalid`);
      }
      return { account_id: item.account_id, budgeted_amount: parsed };
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    let input: BudgetInput;
    let itemInputs: BudgetItemInput[];
    try {
      input = buildBudgetInput();
      itemInputs = buildItems();
    } catch (err) {
      setError((err as Error).message);
      return;
    }

    try {
      const saved =
        isEdit && id
          ? await updateBudget.mutateAsync({ id, input })
          : await createBudget.mutateAsync(input);
      await saveItems.mutateAsync({
        budgetId: saved.id,
        items: itemInputs,
        previousActuals,
      });
      navigate(`/budget/detail/${saved.id}`);
    } catch {
      // The mutations already surfaced toasts; stay on the form.
    }
  }

  if (isEdit && budgetQuery.isLoading) return <LoadingState label="Loading budget…" />;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit budget' : 'New budget'}
        description={isEdit ? budget?.name : `${dateRange({ year, year_type: yearType })}`}
        actions={
          <Button variant="outline" onClick={() => navigate('/budget')}>
            <ArrowLeft />
            Back
          </Button>
        }
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Budget details</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="budget-name">Name</Label>
              <Input
                id="budget-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="2026 Annual Budget"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-2">
                <Label htmlFor="budget-year">Year</Label>
                <Input
                  id="budget-year"
                  type="number"
                  required
                  value={year}
                  onChange={(e) => setYear(Number(e.target.value))}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="budget-year-type">Year type</Label>
                <Select value={yearType} onValueChange={(v) => setYearType(v as YearType)}>
                  <SelectTrigger id="budget-year-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {YEAR_TYPES.map((option) => (
                      <SelectItem key={option} value={option}>
                        {YEAR_TYPE_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="budget-type">Type</Label>
                <Select value={type} onValueChange={(v) => setType(v as BudgetType)}>
                  <SelectTrigger id="budget-type">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {BUDGET_TYPES.map((option) => (
                      <SelectItem key={option} value={option}>
                        {BUDGET_TYPE_LABELS[option]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="budget-account">Account (optional)</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger id="budget-account">
                    <SelectValue placeholder="Org-wide" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Org-wide (no specific account)</SelectItem>
                    {accountOptions.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="budget-opening">Opening balance (₹)</Label>
                <Input
                  id="budget-opening"
                  type="number"
                  step="0.01"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="budget-notes">Notes</Label>
              <Textarea
                id="budget-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Optional context for approvers"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Budgeted accounts</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]">
              <Select value={newAccountId} onValueChange={setNewAccountId}>
                <SelectTrigger aria-label="Account to add">
                  <SelectValue placeholder="Choose an account" />
                </SelectTrigger>
                <SelectContent>
                  {accountOptions
                    .filter((option) => !items.some((item) => item.account_id === option.id))
                    .map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                min="0"
                step="0.01"
                aria-label="Budgeted amount"
                placeholder="Budgeted amount"
                value={newAmount}
                onChange={(e) => setNewAmount(e.target.value)}
              />
              <Button type="button" variant="outline" onClick={addItem}>
                <Plus />
                Add
              </Button>
            </div>

            {items.length === 0 ? (
              <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
                No accounts budgeted yet.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Account</TableHead>
                    <TableHead className="w-[160px] text-right">Budgeted</TableHead>
                    <TableHead className="text-right">Previous period actual</TableHead>
                    <TableHead className="w-[64px]" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((item) => (
                    <TableRow key={item.account_id}>
                      <TableCell>{accountName(item.account_id)}</TableCell>
                      <TableCell>
                        <Input
                          type="number"
                          min="0"
                          step="0.01"
                          className="num h-8 text-right"
                          value={item.budgeted_amount}
                          onChange={(e) => updateItemAmount(item.account_id, e.target.value)}
                        />
                      </TableCell>
                      <TableCell className="num text-right text-muted-foreground">
                        {formatCurrency(previousActuals[item.account_id] ?? 0)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remove ${accountName(item.account_id)}`}
                          onClick={() => removeItem(item.account_id)}
                        >
                          <Trash2 className="text-destructive" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}

            {error ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => navigate('/budget')}>
                Cancel
              </Button>
              <Button type="submit" loading={busy}>
                {isEdit ? 'Save budget' : 'Create budget'}
              </Button>
            </div>
          </CardContent>
        </Card>

      </form>
    </div>
  );
}
