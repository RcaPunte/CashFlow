import { ReportOrganisation } from '@/components/ReportOrganisation';
import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpenCheck, Download, FileText, Plus, Wallet } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import { useOrganization } from '@/features/profile/organization';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { formatCurrency } from '@/lib/format';
import { useAccounts, useDeleteAccount } from './hooks';
import { AccountTree, defaultExpanded } from './components/AccountTree';
import { buildAccountNodes } from './accountTree';
import { calendarPeriod, useLedgerPeriod } from '@/features/ledger/period';
import { LedgerReportExportDialog } from '@/features/ledger/LedgerReportExportDialog';
import { fetchOpeningBalance } from '@/features/cashbook/openingBalanceApi';
import { buildLedgerReport } from '@/features/ledger/ledgerReport';
import { toastError } from '@/stores/toastStore';
import { accountTotals } from '@/features/ledger/ledgerTotals';
import type { Account } from '@/types';

/**
 * Port of `account/ui/main_ac_page.dart` + `account_list_screen.dart` + `ac_tree.dart`.
 */
const EMPTY_ACCOUNTS: Account[] = [];

export default function AccountsPage() {
  const reportDownload = useReportDownload();
  const year = useSelectedYear();
  const navigate = useNavigate();
  const accountsQuery = useAccounts(year);
  const { from, to } = calendarPeriod(year);
  const period = useLedgerPeriod(from, to);
  const [exporting, setExporting] = React.useState(false);
  const profile = useOrganization();
  const [statementOpen, setStatementOpen] = React.useState(false);
  const [organisation, setOrganisation] = React.useState('');
  const [preparer, setPreparer] = React.useState('');
  const deleteAccount = useDeleteAccount();
  const [reportOpen, setReportOpen] = React.useState(false);

  const accounts = accountsQuery.data ?? EMPTY_ACCOUNTS;
  const nodes = React.useMemo(() => buildAccountNodes(accounts), [accounts]);
  // `null` means "not customised yet" → every parent is expanded by default.
  const [expandedOverride, setExpandedOverride] = React.useState<Set<string> | null>(null);
  const [pendingDelete, setPendingDelete] = React.useState<Account | null>(null);

  const defaultOpen = React.useMemo(() => defaultExpanded(nodes), [nodes]);
  const expanded = expandedOverride ?? defaultOpen;

  const summary = React.useMemo(
    () => period.data && accountsQuery.data ? accountTotals(accountsQuery.data, period.data) : null,
    [accountsQuery.data, period.data],
  );

  async function exportAnnual(format: 'pdf' | 'xlsx' | 'annual', name = '') {
    if (!period.data || !accountsQuery.data || exporting) return;
    setExporting(true);
    try {
      const [openingBalance, pdf] = await Promise.all([
        fetchOpeningBalance(year),
        import('@/export/annualPdf'),
      ]);
      const report = buildLedgerReport({
        ...period.data, accounts, openingRows: [], from, to,
      });
      if (format === 'annual') {
        await pdf.exportAnnualPdf(report, openingBalance, name);
      } else {
        const details = { organisation: organisation.trim(), preparer: preparer.trim() };
        if (format === 'pdf') {
          const doc = await pdf.createAnnualPdf(report, openingBalance, new Date(), details);
          doc.save(`CashFlow-Annual-Statement-${year}.pdf`);
        } else {
          const { exportStatementWorkbook } = await import('@/export/statementWorkbook');
          exportStatementWorkbook(report, openingBalance, details);
        }
        setStatementOpen(false);
      }
    } catch (error) {
      if (format === 'annual') throw error;
      toastError('Could not export the annual report', 'Refresh the accounts and try again.');
    } finally {
      setExporting(false);
    }
  }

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
      {reportDownload.dialog}
      <PageHeader
        title="Accounts"
        description={`Chart of accounts for ${year}.`}
        actions={
          <>
            <Button
              variant="outline"
              disabled={!summary || accountsQuery.isError || period.isError}
              onClick={() => setReportOpen(true)}
            >
              <Download />
              Export report
            </Button>
            <Button
              variant="outline"
              loading={exporting && !statementOpen}
              disabled={!summary || accountsQuery.isError || period.isError}
              onClick={() => reportDownload.ask(`Annual report ${year} (PDF)`, name => exportAnnual('annual', name))}
            >
              {!exporting && <FileText />}
              {exporting && !statementOpen ? 'Preparing PDF…' : `Annual report ${year} (PDF)`}
            </Button>
            <Button
              variant="outline"
              disabled={exporting || !summary || accountsQuery.isError || period.isError}
              onClick={() => {
                setOrganisation(profile.name);
                setPreparer(profile.preparer);
                setStatementOpen(true);
              }}
            >
              <BookOpenCheck />
              Annual statement
            </Button>
            <Button onClick={() => navigate('/accounts/add')}>
              <Plus />
              New account
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Accounts" value={String(accounts.length)} />
        <KpiCard label="Money in" value={summary ? formatCurrency(summary.receipts) : "—"} tone="success" />
        <KpiCard label="Money out" value={summary ? formatCurrency(summary.expenses) : "—"} tone="destructive" />
      </div>

      {accountsQuery.isLoading || period.isLoading ? (
        <LoadingState label="Loading accounts…" />
      ) : accountsQuery.isError ? (
        <ErrorState error={accountsQuery.error} onRetry={() => void accountsQuery.refetch()} />
      ) : period.isError ? (
        <ErrorState error={period.error} onRetry={() => void period.refetch()} />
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
              totals={summary?.totals ?? {}}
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

      <Dialog open={statementOpen} onOpenChange={open => !exporting && setStatementOpen(open)}>
        <DialogContent className="max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Annual cash statement · {year}</DialogTitle>
            <DialogDescription>
              1 January to 31 December {year} · INR · Unaudited
            </DialogDescription>
          </DialogHeader>
          <p className="text-sm">
            Includes cash reconciliation, quarterly and monthly figures, and account activity.
            Only the opening balance saved for {year} is used.
          </p>
          <ReportOrganisation value={organisation} onChange={setOrganisation} />
          <div className="space-y-2">
            <Label htmlFor="statement-preparer">Prepared by (optional)</Label>
            <Input id="statement-preparer" value={preparer} maxLength={50}
              onChange={e => setPreparer(e.target.value)} />
          </div>
          <p className="text-sm text-muted-foreground">
            Changes apply to this export only.{' '}
            <Link to="/profile#organization" className="text-primary underline underline-offset-4">
              Edit organisation profile
            </Link>
          </p>
          <DialogFooter>
            <Button variant="outline" disabled={exporting} onClick={() => exportAnnual('xlsx')}>
              <Download /> Download Excel
            </Button>
            <Button disabled={exporting} onClick={() => exportAnnual('pdf')}>
              <Download /> Download PDF
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {reportOpen && (
        <LedgerReportExportDialog key={year} open useYearBalance onOpenChange={setReportOpen} year={year} />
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
