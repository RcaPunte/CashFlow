import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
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
import { exportCsv, csvFilename } from '@/export/csv';
import { exportSheets } from '@/export/excel';
import { exportMonthlyPdf } from '@/export/pdf';
import { formatCurrency, formatMonthKey } from '@/lib/format';
import { MONTH_LABELS } from '@/lib/date';
import { useMonthlySummary } from '../hooks';
import { parseMonthKey } from '../monthlySummary';

/**
 * Port of `cash_book/by_month/ui/monthly_report_screen.dart` — the per-month
 * statement with receipts/expenses split by account (project_docs.md §5.2).
 */
export default function MonthlyReportPage() {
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

  const accountNames = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const account of accountsQuery.data ?? []) map[account.id] = account.name;
    return map;
  }, [accountsQuery.data]);

  const monthLabel = MONTH_LABELS[effectiveMonth - 1];

  function handleExportExcel() {
    if (!summary) return;
    const rows: (string | number)[][] = [
      ['Monthly statement', `${monthLabel} ${effectiveYear}`],
      [],
      ['Opening balance', summary.openingBalance],
      ['Receipts', summary.receipts],
      ['Expenses', summary.expenses],
      ['Closing balance', summary.closingBalance],
      [],
      ['Receipts by account', 'Amount'],
      ...Object.entries(summary.receiptsByAccount).map(([id, amount]) => [
        accountNames[id] ?? id,
        amount,
      ]),
      [],
      ['Expenses by account', 'Amount'],
      ...Object.entries(summary.expensesByAccount).map(([id, amount]) => [
        accountNames[id] ?? id,
        amount,
      ]),
    ];
    exportSheets(
      [{ name: `${monthLabel} ${effectiveYear}`, rows }],
      `cashflow-monthly-${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}.xlsx`,
    );
  }

  function handleExportCsv() {
    if (!summary) return;
    const rows: (string | number)[][] = [
      ['Month', `${monthLabel} ${effectiveYear}`],
      ['Opening balance', summary.openingBalance],
      ['Receipts', summary.receipts],
      ['Expenses', summary.expenses],
      ['Closing balance', summary.closingBalance],
      [],
      ['Receipts by account', 'Amount'],
      ...Object.entries(summary.receiptsByAccount).map(([id, amount]) => [
        accountNames[id] ?? id,
        amount,
      ]),
      [],
      ['Expenses by account', 'Amount'],
      ...Object.entries(summary.expensesByAccount).map(([id, amount]) => [
        accountNames[id] ?? id,
        amount,
      ]),
    ];
    exportCsv(rows, csvFilename(`cashflow-monthly-${effectiveYear}-${String(effectiveMonth).padStart(2, '0')}`));
  }

  async function handleExportPdf() {
    if (!summary) return;
    await exportMonthlyPdf({
      year: effectiveYear,
      monthLabel,
      summary,
      accountNames,
    });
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
                <DropdownMenuItem onSelect={() => void handleExportPdf()}>
                  <FileText />
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleExportExcel}>
                  <FileSpreadsheet />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={handleExportCsv}>
                  <Table2 />
                  CSV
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

      <p className="text-xs text-muted-foreground">
        Statement for {formatMonthKey(summary.monthKey)} · opening balance includes the manual year
        opening balance plus all entries before this month.
      </p>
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
