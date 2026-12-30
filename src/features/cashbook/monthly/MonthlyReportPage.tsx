import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CalendarRange, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { useAccounts } from '@/features/accounts/hooks';
import { formatCurrency, formatMonthKey } from '@/lib/format';
import { MONTH_LABELS, formatDateDMY } from '@/lib/date';
import { useEntries, useMonthlySummary, useOpeningBalance } from '../hooks';
import { parseMonthKey } from '../monthlySummary';
import { buildMonthlyReport } from './monthlyReport';
import { exportMonthlyReport, type MonthlyReportFormat } from './monthlyReportExport';
import { MonthlyReportExportDialog } from './MonthlyReportExportDialog';

/**
 * Port of `cash_book/by_month/ui/monthly_report_screen.dart` — the per-month
 * statement with receipts/expenses split by account (project_docs.md §5.2).
 */
export default function MonthlyReportPage() {
  const reportDownload = useReportDownload();
  const params = useParams<{ month: string }>();
  const year = useSelectedYear();
  const navigate = useNavigate();

  const { year: monthYear, month } = parseMonthKey(params.month ?? `${year}-01`);
  const effectiveYear = Number.isFinite(monthYear) ? monthYear : year;
  const effectiveMonth = Number.isFinite(month) && month >= 1 && month <= 12 ? month : 1;

  const { summary, isLoading, isError, error, refetch } = useMonthlySummary(
    effectiveMonth,
    effectiveYear,
  );
  const accountsQuery = useAccounts(effectiveYear);
  const entriesQuery = useEntries(effectiveYear);
  const openingQuery = useOpeningBalance(effectiveYear);
  const [allMonthsOpen, setAllMonthsOpen] = React.useState(false);

  const accountNames = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const account of accountsQuery.data ?? []) map[account.id] = account.name;
    return map;
  }, [accountsQuery.data]);

  /** The same report model the export dialog builds — scoped to this month. */
  const report = React.useMemo(
    () =>
      buildMonthlyReport({
        entries: entriesQuery.data ?? [],
        yearOpeningBalance: openingQuery.data ?? 0,
        year: effectiveYear,
        scope: effectiveMonth,
        accountNames,
      }),
    [entriesQuery.data, openingQuery.data, effectiveYear, effectiveMonth, accountNames],
  );

  const monthLabel = MONTH_LABELS[effectiveMonth - 1];
  /** Every entry of the month, oldest first — the same rows the exports list. */
  const transactions = report.months[0].transactions;

  function handleExport(format: MonthlyReportFormat) {
    if (!summary) return;
    reportDownload.ask(`Monthly report (${format.toUpperCase()})`, name =>
      exportMonthlyReport(report, format, name));
  }

  if (isLoading) return <LoadingState label="Loading statement…" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;
  if (!summary) {
    return (
      <EmptyState
        icon={FileText}
        title="Statement unavailable"
        description="We couldn't build this month's statement."
      />
    );
  }

  return (
    <div className="space-y-6">
      {reportDownload.dialog}
      <PageHeader
        title={`${monthLabel} ${effectiveYear}`}
        description="Monthly cash statement"
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/reports')}>
              <ArrowLeft />
              Back
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>
                  <Download />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => handleExport('pdf')}>
                  <FileText />
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleExport('excel')}>
                  <FileSpreadsheet />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => handleExport('csv')}>
                  <Table2 />
                  CSV
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setAllMonthsOpen(true)}>
                  <CalendarRange />
                  All months…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Opening balance" value={formatCurrency(summary.openingBalance)} />
        <Stat label="Receipts" value={formatCurrency(summary.receipts)} tone="success" />
        <Stat label="Expenses" value={formatCurrency(summary.expenses)} tone="destructive" />
        <Stat label="Closing balance" value={formatCurrency(summary.closingBalance)} />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <BreakdownCard
          title="Receipts by account"
          rows={summary.receiptsByAccount}
          accountNames={accountNames}
          total={summary.receipts}
          tone="success"
          emptyLabel="No receipts this month"
        />
        <BreakdownCard
          title="Expenses by account"
          rows={summary.expensesByAccount}
          accountNames={accountNames}
          total={summary.expenses}
          tone="destructive"
          emptyLabel="No expenses this month"
        />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">
            {transactions.length} {transactions.length === 1 ? 'transaction' : 'transactions'}
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {transactions.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">No transactions this month</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="hidden md:table-cell">Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {transactions.map((tx) => (
                  <TableRow key={tx.id}>
                    <TableCell className="num whitespace-nowrap">
                      {formatDateDMY(tx.date)}
                    </TableCell>
                    <TableCell className="max-w-[280px] truncate">
                      {tx.description || '—'}
                    </TableCell>
                    <TableCell className="hidden max-w-[200px] truncate md:table-cell">
                      {tx.account || '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={tx.type === 'debit' ? 'success' : 'destructive'}>
                        {tx.typeLabel}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={
                        tx.type === 'debit'
                          ? 'num whitespace-nowrap text-right font-medium text-success'
                          : 'num whitespace-nowrap text-right font-medium text-destructive'
                      }
                    >
                      {tx.type === 'debit' ? '+' : '−'}
                      {formatCurrency(tx.amount)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <p className="text-xs text-muted-foreground">
        Statement for {formatMonthKey(summary.monthKey)} · opening balance includes the manual year
        opening balance plus all entries before this month.
      </p>

      <MonthlyReportExportDialog
        open={allMonthsOpen}
        onOpenChange={setAllMonthsOpen}
        year={effectiveYear}
      />
    </div>
  );
}

function Stat({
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

function BreakdownCard({
  title,
  rows,
  accountNames,
  total,
  tone,
  emptyLabel,
}: {
  title: string;
  rows: Record<string, number>;
  accountNames: Record<string, string>;
  total: number;
  tone: 'success' | 'destructive';
  emptyLabel: string;
}) {
  const entries = Object.entries(rows).sort((a, b) => b[1] - a[1]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="p-0">
        {entries.length === 0 ? (
          <p className="px-6 pb-6 text-sm text-muted-foreground">{emptyLabel}</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Account</TableHead>
                <TableHead className="text-right">Amount</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {entries.map(([id, amount]) => (
                <TableRow key={id}>
                  <TableCell>{accountNames[id] ?? id}</TableCell>
                  <TableCell
                    className={
                      tone === 'success' ? 'num text-right text-success' : 'num text-right text-destructive'
                    }
                  >
                    {formatCurrency(amount)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter>
              <TableRow>
                <TableCell>Total</TableCell>
                <TableCell className="num text-right font-semibold">{formatCurrency(total)}</TableCell>
              </TableRow>
            </TableFooter>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
