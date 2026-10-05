import * as React from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, FileSpreadsheet } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { MONTH_LABELS } from '@/lib/date';
import { formatCurrency } from '@/lib/format';
import { useMonthlyTotals } from '../hooks';
import { keyForDate } from '../monthlySummary';

/**
 * Port of `ledger/ui/monthly_ledger_list_screen.dart` — the month index behind
 * the dashboard's "Reports" card.
 */
export default function MonthlyReportListPage() {
  const year = useSelectedYear();
  const { totals, isLoading, isError, error, refetch } = useMonthlyTotals(year);

  const months = React.useMemo(
    () =>
      Array.from({ length: 12 }, (_, index) => {
        const month = index + 1;
        const key = keyForDate(new Date(year, index, 1));
        return { month, key, label: MONTH_LABELS[index], totals: totals[key] };
      }),
    [totals, year],
  );

  const hasData = months.some((m) => Boolean(m.totals));

  if (isLoading) return <LoadingState label="Loading reports…" />;
  if (isError) return <ErrorState error={error} onRetry={refetch} />;

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description={`Monthly statements for ${year}.`} />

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
                  <TableHead className="w-[60px]" />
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
                      <Button variant="ghost" size="icon" asChild>
                        <Link to={`/reports/${item.key}`} aria-label={`Open ${item.label} report`}>
                          <ChevronRight />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
