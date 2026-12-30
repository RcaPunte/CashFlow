import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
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
import { useQuery } from '@tanstack/react-query';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { dateInputValue, toDateOnly } from '@/lib/date';
import { cn } from '@/lib/utils';
import { flattenAccountOptions } from '@/features/accounts/accountTree';
import { useAccounts } from '@/features/accounts/hooks';
import { fetchEntryById } from './api';
import { useCreateEntry, useDeleteEntry, useUpdateEntry } from './hooks';
import type { EntryInput, EntryType } from '@/types';

const TYPE_OPTIONS: { value: EntryType; label: string }[] = [
  { value: 'debit', label: 'Receipt' },
  { value: 'credit', label: 'Expense' },
];

/**
 * Port of `cash_book/ui/cash_book_add_edit_screen.dart`.
 *
 * ⚠️ The Flutter screen resolves a picked sub-account into `account_id` and never
 * writes `sub_account_id` (project_docs.md §3.3.1 #4) — the port does the same.
 */
export default function AddEditEntryPage() {
  const params = useParams<{ id: string }>();
  const entryId = params.id;
  const isEdit = Boolean(entryId);
  const year = useSelectedYear();
  const navigate = useNavigate();

  const accountsQuery = useAccounts(year);
  const entryQuery = useQuery({
    queryKey: ['entry', entryId],
    queryFn: () => fetchEntryById(entryId as string),
    enabled: isEdit,
  });

  const createEntry = useCreateEntry();
  const updateEntry = useUpdateEntry();
  const deleteEntry = useDeleteEntry();

  const accountOptions = React.useMemo(
    () => flattenAccountOptions(accountsQuery.data ?? []),
    [accountsQuery.data],
  );

  const [date, setDate] = React.useState(() => toDateOnly(new Date()));
  const [type, setType] = React.useState<EntryType>('debit');
  const [amount, setAmount] = React.useState('');
  const [accountId, setAccountId] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);
  const [hydrated, setHydrated] = React.useState(false);
  const [confirmSave, setConfirmSave] = React.useState(false);
  const [confirmDelete, setConfirmDelete] = React.useState(false);

  // Prefill from the loaded entry (edit) or the first account (create).
  React.useEffect(() => {
    if (hydrated) return;
    if (isEdit) {
      if (!entryQuery.data) return;
      setDate(entryQuery.data.date);
      setType(entryQuery.data.type);
      setAmount(String(entryQuery.data.amount));
      setAccountId(entryQuery.data.account_id);
      setDescription(entryQuery.data.description ?? '');
      setHydrated(true);
      return;
    }
    if (accountOptions.length > 0 && !accountId) {
      setAccountId(accountOptions[0].id);
      setHydrated(true);
    }
  }, [accountId, accountOptions, entryQuery.data, hydrated, isEdit]);

  function buildInput(): EntryInput {
    const parsedAmount = Number(amount);
    if (amount.trim() === '' || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      throw new Error('Enter an amount greater than zero');
    }
    if (!accountId) throw new Error('Select an account');
    if (!date) throw new Error('Select a date');
    return {
      date,
      amount: parsedAmount,
      type,
      account_id: accountId,
      description: description.trim() || null,
    };
  }

  async function handleConfirmSave() {
    setError(null);
    let input: EntryInput;
    try {
      input = buildInput();
    } catch (err) {
      setError((err as Error).message);
      setConfirmSave(false);
      return;
    }
    try {
      if (isEdit && entryId) await updateEntry.mutateAsync({ id: entryId, input });
      else await createEntry.mutateAsync(input);
      setConfirmSave(false);
      navigate('/cashbook');
    } catch {
      // The mutation's onError already raised a toast.
      setConfirmSave(false);
    }
  }

  async function handleDelete() {
    if (!entryId) return;
    try {
      await deleteEntry.mutateAsync(entryId);
    } finally {
      setConfirmDelete(false);
      navigate('/cashbook');
    }
  }

  if (isEdit && entryQuery.isLoading) return <LoadingState label="Loading entry…" />;
  if (isEdit && entryQuery.isError) {
    return <ErrorState error={entryQuery.error} onRetry={() => void entryQuery.refetch()} />;
  }

  const noAccounts = !accountsQuery.isLoading && accountOptions.length === 0;
  const busy = createEntry.isPending || updateEntry.isPending;


  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit entry' : 'New entry'}
        description={`Year ${year}`}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft />
              Back
            </Button>
            <Button variant="outline" onClick={() => navigate('/import')}>
              <FileSpreadsheet />
              Import
            </Button>
            {isEdit ? (
              <Button variant="destructive" onClick={() => setConfirmDelete(true)}>
                <Trash2 />
                Delete
              </Button>
            ) : null}
          </>
        }
      />

      <Card className="max-w-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Entry details</CardTitle>
        </CardHeader>
        <CardContent>
          {noAccounts ? (
            <div className="rounded-lg border border-dashed p-6 text-center text-sm">
              <p className="font-medium">No accounts found for {year}</p>
              <p className="mt-1 text-muted-foreground">
                Create an account before recording entries.
              </p>
              <Button className="mt-3" onClick={() => navigate('/accounts/add')}>
                New account
              </Button>
            </div>
          ) : (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                setError(null);
                try {
                  buildInput();
                } catch (err) {
                  setError((err as Error).message);
                  return;
                }
                setConfirmSave(true);
              }}
            >
              <div className="space-y-2">
                <Label>Type</Label>
                <div className="flex gap-2">
                  {TYPE_OPTIONS.map((option) => (
                    <button
                      key={option.value}
                      type="button"
                      onClick={() => setType(option.value)}
                      className={cn(
                        'flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                        type === option.value
                          ? option.value === 'debit'
                            ? 'border-success bg-success/10 text-success'
                            : 'border-destructive bg-destructive/10 text-destructive'
                          : 'border-input hover:bg-accent',
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="entry-date">Date</Label>
                  <Input
                    id="entry-date"
                    type="date"
                    required
                    value={dateInputValue(date)}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="entry-amount">Amount (₹)</Label>
                  <Input
                    id="entry-amount"
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="entry-account">Account</Label>
                <Select value={accountId} onValueChange={setAccountId}>
                  <SelectTrigger id="entry-account">
                    <SelectValue placeholder="Select an account" />
                  </SelectTrigger>
                  <SelectContent>
                    {accountOptions.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {`${'\u00A0\u00A0'.repeat(option.depth)}${option.label}`}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <Label htmlFor="entry-description">Description</Label>
                <Textarea
                  id="entry-description"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Optional note"
                />
              </div>

              {error ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {error}
                </p>
              ) : null}

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => navigate(-1)}>
                  Cancel
                </Button>
                <Button type="submit" loading={busy}>
                  {isEdit ? 'Save changes' : 'Save entry'}
                </Button>
              </div>

            </form>
          )}
        </CardContent>
      </Card>

      <ConfirmDialog
        open={confirmSave}
        onOpenChange={setConfirmSave}
        title={isEdit ? 'Save changes?' : 'Save entry?'}
        description={`${type === 'debit' ? 'Receipt' : 'Expense'} of ₹${amount || '0'} on ${dateInputValue(date)}.`}
        confirmLabel="Save"
        loading={busy}
        onConfirm={() => void handleConfirmSave()}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Delete entry?"
        description="This cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteEntry.isPending}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
