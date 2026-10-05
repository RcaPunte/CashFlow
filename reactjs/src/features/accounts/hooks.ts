import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/lib/supabase';
import { toDateOnly } from '@/lib/date';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { invalidateAccountData, qk } from '@/lib/queryKeys';
import { toast, toastError } from '@/stores/toastStore';
import { aggregateTotals } from './accountTree';
import {
  createAccount,
  deleteAccount,
  fetchAccountById,
  fetchAccounts,
  updateAccount,
  type RawAccountTotals,
} from './api';
import type { Account, AccountInput, AccountTotals } from '@/types';

/** E8 — per-account `{ in, out }` totals from Jan 1 of the year up to *now*. */
async function fetchRawAccountTotals(year: number): Promise<RawAccountTotals> {
  const { data, error } = await supabase
    .from('entries')
    .select('account_id, amount, type')
    .gte('date', `${year}-01-01`)
    .lte('date', toDateOnly(new Date()));

  if (error) throw error;

  const totals: RawAccountTotals = {};
  for (const row of data ?? []) {
    const accountId = row.account_id as string | null;
    if (!accountId) continue;
    const bucket = totals[accountId] ?? { in: 0, out: 0 };
    const amount = Number(row.amount ?? 0);
    if (row.type === 'debit') bucket.in += amount;
    else if (row.type === 'credit') bucket.out += amount;
    totals[accountId] = bucket;
  }
  return totals;
}

export function useAccounts(year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  return useQuery({
    queryKey: qk.accounts(effectiveYear),
    queryFn: () => fetchAccounts(effectiveYear),
  });
}

export function useAccount(accountId: string | undefined) {
  return useQuery({
    queryKey: ['account', accountId],
    queryFn: () => fetchAccountById(accountId as string),
    enabled: Boolean(accountId),
  });
}

/**
 * Port of `accountTotalsProvider` — raw entry totals rolled up through the
 * account hierarchy (`aggregateTotals`).
 */
export function useAccountTotals(year?: number) {
  const selectedYear = useSelectedYear();
  const effectiveYear = year ?? selectedYear;
  return useQuery({
    queryKey: qk.accountTotals(effectiveYear),
    queryFn: async (): Promise<Record<string, AccountTotals>> => {
      const [raw, accounts] = await Promise.all([
        fetchRawAccountTotals(effectiveYear),
        fetchAccounts(effectiveYear),
      ]);
      return aggregateTotals(accounts, raw);
    },
  });
}

export function useCreateAccount() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: (input: AccountInput) => createAccount(input),
    onSuccess: (account) => {
      invalidateAccountData(client, year);
      void client.invalidateQueries({ queryKey: qk.accountsAll() });
      toast({ title: 'Account created', description: account.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not create account', String((error as Error).message)),
  });
}

export function useUpdateAccount() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AccountInput }) => updateAccount(id, input),
    onSuccess: (account) => {
      invalidateAccountData(client, year);
      void client.invalidateQueries({ queryKey: ['account', account.id] });
      toast({ title: 'Account updated', description: account.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not update account', String((error as Error).message)),
  });
}

export function useDeleteAccount() {
  const client = useQueryClient();
  const year = useSelectedYear();
  return useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      invalidateAccountData(client, year);
      void client.invalidateQueries({ queryKey: qk.accountsAll() });
      toast({ title: 'Account deleted', variant: 'success' });
    },
    onError: (error) => toastError('Could not delete account', String((error as Error).message)),
  });
}

export type { Account };
