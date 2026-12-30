import * as React from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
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
import { useSelectedYear } from '@/hooks/useSelectedYear';
import {
  ACCOUNT_TYPES,
  ACCOUNT_TYPE_LABELS,
  LIMIT_PERIODS,
  LIMIT_PERIOD_LABELS,
} from '@/lib/constants';
import { cn } from '@/lib/utils';
import { useAccount, useAccounts, useCreateAccount, useUpdateAccount } from './hooks';
import type { Account, AccountInput, AccountType, LimitPeriod } from '@/types';

interface FormLocationState {
  account?: Account;
  parentAccountId?: string;
}

/**
 * Port of `account/ui/create_ac.dart`, `account_add_screen.dart` and
 * `account_edit_screen.dart`.
 *
 * `year` always comes from the global year selector (the Flutter add screen
 * forgot to send it — project_docs.md §3.5.3) and `user_id` is always sent.
 */
export default function AccountFormPage() {
  const year = useSelectedYear();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams<{ id?: string }>();
  const state = (location.state ?? {}) as FormLocationState;

  const accountsQuery = useAccounts(year);
  const editId = params.id ?? state.account?.id;
  const accountQuery = useAccount(editId);

  const account = state.account ?? accountQuery.data ?? undefined;
  const isEdit = Boolean(editId);

  const createAccount = useCreateAccount();
  const updateAccount = useUpdateAccount();

  const [name, setName] = React.useState('');
  const [description, setDescription] = React.useState('');
  const [accountType, setAccountType] = React.useState<AccountType>('custom');
  const [limitAmount, setLimitAmount] = React.useState('');
  const [limitPeriod, setLimitPeriod] = React.useState<LimitPeriod>('monthly');
  const [parentId, setParentId] = React.useState<string>('none');
  const [error, setError] = React.useState<string | null>(null);
  const [hydrated, setHydrated] = React.useState(false);

  // Hydrate the form once the account (edit) or route state is available.
  React.useEffect(() => {
    if (hydrated) return;
    if (account) {
      setName(account.name);
      setDescription(account.description ?? '');
      setAccountType(account.account_type ?? 'custom');
      setLimitAmount(account.limit_amount != null ? String(account.limit_amount) : '');
      setLimitPeriod(account.limit_period ?? 'monthly');
      setParentId(account.parent_account_id ?? 'none');
      setHydrated(true);
    } else if (!isEdit && accountsQuery.isFetched) {
      setParentId(state.parentAccountId ?? 'none');
      setHydrated(true);
    }
  }, [account, accountsQuery.isFetched, hydrated, isEdit, state.parentAccountId]);

  const parentOptions = React.useMemo(
    () => (accountsQuery.data ?? []).filter((a) => a.id !== editId),
    [accountsQuery.data, editId],
  );

  /** Validate + map the local form state onto the Supabase payload. */
  function buildInput(): AccountInput {
    const trimmed = limitAmount.trim();
    const parsedLimit = trimmed === '' ? null : Number(trimmed);
    if (parsedLimit !== null && (!Number.isFinite(parsedLimit) || parsedLimit < 0)) {
      throw new Error('Limit amount must be a non-negative number');
    }
    return {
      name: name.trim(),
      description: description.trim() || null,
      account_type: accountType,
      limit_amount: parsedLimit,
      limit_period: parsedLimit === null ? null : limitPeriod,
      parent_account_id: parentId === 'none' ? null : parentId,
      year,
    };
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError('Account name is required');
      return;
    }

    let input: AccountInput;
    try {
      input = buildInput();
    } catch (err) {
      setError((err as Error).message);
      return;
    }

    try {
      if (isEdit && editId) await updateAccount.mutateAsync({ id: editId, input });
      else await createAccount.mutateAsync(input);
      navigate('/accounts');
    } catch {
      // onError already surfaced a toast; keep the user on the form.
    }
  }

  if (isEdit && accountQuery.isLoading && !account) {
    return <LoadingState label="Loading account…" />;
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit account' : 'New account'}
        description={isEdit ? account?.name : `Year ${year}`}
        actions={
          <Button variant="outline" onClick={() => navigate('/accounts')}>
            <ArrowLeft />
            Back
          </Button>
        }
      />

      <Card className="max-w-2xl">
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {isEdit ? 'Account details' : 'Create an account'}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="account-name">Account name</Label>
              <Input
                id="account-name"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cash, Bank, Wallet…"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="account-description">Description</Label>
              <Textarea
                id="account-description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Optional description"
              />
            </div>

            <div className="space-y-2">
              <Label>Account type</Label>
              <div className="flex gap-2">
                {ACCOUNT_TYPES.map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => setAccountType(type)}
                    className={cn(
                      'flex-1 rounded-md border px-3 py-2 text-sm font-medium transition-colors',
                      accountType === type
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-input hover:bg-accent',
                    )}
                  >
                    {ACCOUNT_TYPE_LABELS[type]}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="account-limit">Limit amount (optional)</Label>
                <Input
                  id="account-limit"
                  type="number"
                  min="0"
                  step="0.01"
                  value={limitAmount}
                  onChange={(e) => setLimitAmount(e.target.value)}
                  placeholder="5000, 10000…"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="account-limit-period">Limit period</Label>
                <Select
                  value={limitPeriod}
                  onValueChange={(value) => setLimitPeriod(value as LimitPeriod)}
                >
                  <SelectTrigger id="account-limit-period">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {LIMIT_PERIODS.map((period) => (
                      <SelectItem key={period} value={period}>
                        {LIMIT_PERIOD_LABELS[period]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="account-parent">Parent account (optional)</Label>
              <Select value={parentId} onValueChange={setParentId}>
                <SelectTrigger id="account-parent">
                  <SelectValue placeholder="No parent" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">No parent (top level)</SelectItem>
                  {parentOptions.map((option) => (
                    <SelectItem key={option.id} value={option.id}>
                      {option.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Sub-accounts roll their totals up into the parent account.
              </p>
            </div>

            {error ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {error}
              </p>
            ) : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => navigate('/accounts')}>
                Cancel
              </Button>
              <Button type="submit" loading={createAccount.isPending || updateAccount.isPending}>
                {isEdit ? 'Save changes' : 'Create account'}
              </Button>
            </div>

          </form>

        </CardContent>
      </Card>
    </div>
  );
}
