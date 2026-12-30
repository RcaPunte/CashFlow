import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { invalidateAccountData, qk } from '@/lib/queryKeys';
import { toast, toastError } from '@/stores/toastStore';
import {
  createAccount,
  deleteAccount,
  fetchAccountById,
  fetchAccounts,
  updateAccount,
} from './api';
import type { Account, AccountInput } from '@/types';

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

export function useCreateAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (input: AccountInput) => createAccount(input),
    onSuccess: (account) => {
      invalidateAccountData(client);
      toast({ title: 'Account created', description: account.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not create account', String((error as Error).message)),
  });
}

export function useUpdateAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: AccountInput }) => updateAccount(id, input),
    onSuccess: (account) => {
      invalidateAccountData(client);
      void client.invalidateQueries({ queryKey: ['account', account.id] });
      toast({ title: 'Account updated', description: account.name, variant: 'success' });
    },
    onError: (error) => toastError('Could not update account', String((error as Error).message)),
  });
}

export function useDeleteAccount() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteAccount(id),
    onSuccess: () => {
      invalidateAccountData(client);
      toast({ title: 'Account deleted', variant: 'success' });
    },
    onError: (error) => toastError('Could not delete account', String((error as Error).message)),
  });
}

export type { Account };
