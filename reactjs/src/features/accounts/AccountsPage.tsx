import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { Plus, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { formatCurrency } from '@/lib/format';
import { useAccounts, useAccountTotals, useDeleteAccount } from './hooks';
import { AccountTree, defaultExpanded } from './components/AccountTree';
import { buildAccountNodes } from './accountTree';
import type { Account } from '@/types';

/**
 * Port of `account/ui/main_ac_page.dart` + `account_list_screen.dart` + `ac_tree.dart`.
 */
const EMPTY_ACCOUNTS: Account[] = [];

export default function AccountsPage() {
  const year = useSelectedYear();
  const navigate = useNavigate();
  const accountsQuery = useAccounts(year);
  const totalsQuery = useAccountTotals(year);
  const deleteAccount = useDeleteAccount();

  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const nodes = React.useMemo(() => buildAccountNodes(accounts), [accounts]);
  // `null` means "not customised yet" → every parent is expanded by default.
  const [expandedOverride, setExpandedOverride] = React.useState<Set<string> | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<Account | null>(null);

  const defaultOpen = React.useMemo(() => defaultExpanded(nodes), [nodes]);
  const expanded = expandedOverride ?? defaultOpen;

  const totals = totalsQuery.data ?? {};
  const totalsValues = Object.values(totals);
  const totalIn = totalsValues.reduce((sum, t) => sum + t.in, 0);
  const totalOut = totalsValues.reduce((sum, t) => sum + t.out, 0);

  function handleToggle(id: string) {
    const next = new Set(expanded);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setExpandedOverride(next);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    try {
      await deleteAccount.mutateAsync(pendingDelete.id);
      setPendingDelete(null);
    } catch {
      // The mutation's onError already surfaced a toast.
      setPendingDelete(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Accounts"
        description={`Chart of accounts for ${year}.`}
        actions={
          <Button onClick={() => navigate('/accounts/add')}>
            <Plus />
            New account
          </Button>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Accounts" value={String(accounts.length)} />
        <KpiCard label="Money in (year to date)" value={formatCurrency(totalIn)} tone="success" />
        <KpiCard label="Money out (year to date)" value={formatCurrency(totalOut)} tone="destructive" />
      </div>

      {accountsQuery.isLoading ? (
        <LoadingState label="Loading accounts…" />
      ) : accountsQuery.isError ? (
        <ErrorState error={accountsQuery.error} onRetry={() => void accountsQuery.refetch()} />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={Wallet}
          title="No accounts yet"
          description={`Create your first account for ${year}. Accounts are scoped by year.`}
          action={
            <Button onClick={() => navigate('/accounts/add')}>
              <Plus />
              New account
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Account hierarchy</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <AccountTree
              nodes={nodes}
              totals={totals}
              expanded={expanded}
              onToggle={handleToggle}
              onEdit={(account) => navigate('/accounts/edit', { state: { account } })}
              onDelete={(account) => setPendingDelete(account)}
              onAddChild={(parent) =>
                navigate('/accounts/add', { state: { parentAccountId: parent.id } })
              }
            />
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete account?"
        description={
          pendingDelete
            ? `“${pendingDelete.name}” will be removed. Accounts with existing cash-book entries cannot be deleted.`
            : undefined
        }
        confirmLabel="Delete"
        destructive
        loading={deleteAccount.isPending}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}

function KpiCard({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'destructive';
}) {
  return (
    <Card>
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <p
          className={
            tone === 'success'
              ? 'num text-xl font-semibold text-success'
              : tone === 'destructive'
                ? 'num text-xl font-semibold text-destructive'
                : 'num text-xl font-semibold'
          }
        >
          {value}
        </p>
      </CardContent>
    </Card>
  );
}
