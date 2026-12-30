import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, Download, FileSpreadsheet, FileText, Table2 } from 'lucide-react';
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
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { MONTH_LABELS, MONTH_LABELS_LONG } from '@/lib/date';
import { formatCurrency } from '@/lib/format';
import { useAccounts } from '@/features/accounts/hooks';
import { useEntries, useMonthlyTotals, useOpeningBalance } from '../hooks';
import { keyForDate } from '../monthlySummary';
import { buildMonthlyReport } from './monthlyReport';
import { exportMonthlyReport, type MonthlyReportFormat } from './monthlyReportExport';
import { MonthlyReportExportDialog } from './MonthlyReportExportDialog';

/**
 * Port of `ledger/ui/monthly_ledger_list_screen.dart` — the month index behind
 * the dashboard's "Reports" card.
 *
 * Exports: every row has its own PDF / Excel / CSV menu for that single month,
 * and the header Export opens the month picker (a single month or all months).
 */
export default function MonthlyReportListPage() {
  const reportDownload = useReportDownload();
  const year = useSelectedYear();
  const { totals, isLoading, isError, error, refetch } = useMonthlyTotals(year);
  const entriesQuery = useEntries(year);
  const openingQuery = useOpeningBalance(year);
  const accountsQuery = useAccounts(year);
  const [exportOpen, setExportOpen] = React.useState(false);

  const months = React.useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;
        const key = keyForDate(new Date(year, index, 1));
        return {
          month,
          key,
          label: MONTH_LABELS[index],
          longLabel: MONTH_LABELS_LONG[index],
          totals: totals[key],
        };
      }),
    [totals, year],
  );

  const accountNames = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const account of accountsQuery.data ?? []) map[account.id] = account.name;
    return map;
  }, [accountsQuery.data]);

  const hasData = months.some((m) => Boolean(m.totals));

  /** Export one month's own report (PDF / Excel / CSV). */
  function handleExportMonth(month: number, format: MonthlyReportFormat) {
    const report = buildMonthlyReport({
      entries: entriesQuery.data ?? [],
      yearOpeningBalance: openingQuery.data ?? 0,
      year,
      scope: month,
      accountNames,
    });
    reportDownload.ask(`Monthly report (${format.toUpperCase()})`, name =>
      exportMonthlyReport(report, format, name));
  }

  if (isLoading) return <LoadingState label="Loading reports…" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      {reportDownload.dialog}
      <PageHeader
        title="Reports"
        description={`Monthly statements for ${year}.`}
        actions={
          <Button onClick={() => setExportOpen(true)} disabled={!hasData}>
            <Download />
            Export
          </Button>
        }
      />

      {!hasData ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No entries for this year"
          description="Once entries exist, each month gets a statement you can export."
        />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Months</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Opening</TableHead>
                  <TableHead className="text-right">Receipts</TableHead>
                  <TableHead className="text-right">Expenses</TableHead>
                  <TableHead className="text-right">Closing</TableHead>
                  <TableHead className="w-[96px]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {months.map((item) => (
                  <TableRow key={item.key}>
                    <TableCell className="font-medium">{item.label}</TableCell>
                    <TableCell className="num text-right">
                      {item.totals ? formatCurrency(item.totals.openingBalance) : '—'}
                    </TableCell>
                    <TableCell className="num text-right text-success">
                      {item.totals ? formatCurrency(item.totals.receipts) : '—'}
                    </TableCell>
                    <TableCell className="num text-right text-destructive">
                      {item.totals ? formatCurrency(item.totals.expenses) : '—'}
                    </TableCell>
                    <TableCell className="num text-right font-medium">
                      {item.totals ? formatCurrency(item.totals.balance) : '—'}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label={`Export ${item.longLabel} ${year} report`}
                              disabled={!item.totals}
                            >
                              <Download />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onSelect={() => handleExportMonth(item.month, 'pdf')}>
                              <FileText />
                              PDF
                            </DropdownMenuItem>
                            <DropdownMenuItem
                              onSelect={() => handleExportMonth(item.month, 'excel')}
                            >
                              <FileSpreadsheet />
                              Excel
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => handleExportMonth(item.month, 'csv')}>
                              <Table2 />
                              CSV
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        <Button variant="ghost" size="icon" asChild>
                          <Link to={`/reports/${item.key}`} aria-label={`Open ${item.label} report`}>
                            <ChevronRight />
                          </Link>
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <MonthlyReportExportDialog open={exportOpen} onOpenChange={setExportOpen} year={year} />
    </div>
  );
}
