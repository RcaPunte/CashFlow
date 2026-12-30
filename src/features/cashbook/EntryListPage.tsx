import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDownRight,
  ArrowUpRight,
  Download,
  FileSpreadsheet,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Table2,
  Trash2,
  Wallet,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { EmptyState, ErrorState, LoadingState } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { dateInputValue, formatDateDMY, parseDateOnly } from '@/lib/date';
import { formatCurrency, formatMonthKey } from '@/lib/format';
import { ENTRY_TYPES, ENTRY_TYPE_LABELS, SORT_OPTIONS } from '@/lib/constants';
import { useCashbookFilterStore } from '@/stores/cashbookFilterStore';
import { exportCsv, csvFilename } from '@/export/csv';
import { exportCashbookReportExcel } from '@/export/excel';
import { exportCashbookReportPdf } from '@/export/pdf';
import { useDeleteEntry, useFilteredEntries, useMonthlyTotals, useOpeningBalance } from './hooks';
import { sumEntryTotals } from './monthlySummary';
import { buildCashbookReport, cashbookReportCsvRows } from './cashbookReport';
import type { Entry, EntryType, SortOption } from '@/types';

/**
 * Port of `cash_book/ui/cash_book_list_screen.dart` — the whole year is fetched
 * once and filtered/sorted client-side (`cash_book_controller.dart`), with the
 * monthly receipts/expenses totals listed at the bottom (`monthlyTotalsProvider`).
 */
export default function EntryListPage() {
  const reportDownload = useReportDownload();
  const year = useSelectedYear();
  const navigate = useNavigate();
  const { entries, isLoading, isError, error, refetch } = useFilteredEntries(year);
  const openingBalance = useOpeningBalance(year);
  const monthlyTotals = useMonthlyTotals(year);
  const deleteEntry = useDeleteEntry();

  const filter = useCashbookFilterStore();
  const [pendingDelete, setPendingDelete] = React.useState<Entry | null>(null);

  const monthKeys = React.useMemo(
    () => Object.keys(monthlyTotals.totals).sort((a, b) => b.localeCompare(a)),
    [monthlyTotals.totals],
  );

  /** Totals for the entries currently on screen (after search/type/date filters). */
  const totals = React.useMemo(() => sumEntryTotals(entries), [entries]);

  /** The export mirrors what's on screen: filtered entries + totals + monthly table. */
  const report = React.useMemo(
    () =>
      buildCashbookReport({
        entries,
        year,
        openingBalance: openingBalance.data ?? 0,
        monthlyTotals: monthlyTotals.totals,
        filter,
      }),
    [entries, year, openingBalance.data, monthlyTotals.totals, filter],
  );

  function handleExportPdf(organisation: string) {
    if (entries.length === 0) return;
    return exportCashbookReportPdf(report, organisation);
  }

  function handleExportExcel(organisation: string) {
    if (entries.length === 0) return;
    exportCashbookReportExcel(report, organisation);
  }

  function handleExportCsv(organisation: string) {
    if (entries.length === 0) return;
    exportCsv(cashbookReportCsvRows(report), csvFilename(`cashflow-cashbook-report-${year}`), organisation);
  }

  async function confirmDelete() {
    if (!pendingDelete) return;
    try {
      await deleteEntry.mutateAsync(pendingDelete.id);
    } finally {
      setPendingDelete(null);
    }
  }

  return (
    <div className="space-y-6">
      {reportDownload.dialog}
      <PageHeader
        title="Cash book"
        description={`All entries for ${year}.`}
        actions={
          <>
            <Button variant="outline" onClick={() => void refetch()}>
              <RefreshCw />
              Refresh
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button disabled={entries.length === 0}>
                  <Download />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => reportDownload.ask('Cashbook report (PDF)', handleExportPdf)}>
                  <FileText />
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => reportDownload.ask('Cashbook report (Excel)', handleExportExcel)}>
                  <FileSpreadsheet />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => reportDownload.ask('Cashbook report (CSV)', handleExportCsv)}>
                  <Table2 />
                  CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            <Button variant="outline" onClick={() => navigate('/import')}>
              <FileSpreadsheet />
              Import
            </Button>
            <Button onClick={() => navigate('/entries/add')}>
              <Plus />
              New entry
            </Button>
          </>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-5">
          <div className="space-y-1.5">
            <Label htmlFor="filter-search">Search</Label>
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                id="filter-search"
                className="pl-8"
                placeholder="Description or amount"
                value={filter.search}
                onChange={(e) => filter.setSearch(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-type">Type</Label>
            <Select
              value={filter.type}
              onValueChange={(value) => filter.setType(value as EntryType | 'all')}
            >
              <SelectTrigger id="filter-type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All types</SelectItem>
                {ENTRY_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {ENTRY_TYPE_LABELS[type]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-from">From</Label>
            <Input
              id="filter-from"
              type="date"
              value={dateInputValue(filter.fromDate)}
              onChange={(e) =>
                filter.setFromDate(e.target.value ? parseDateOnly(e.target.value) : null)
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-to">To</Label>
            <Input
              id="filter-to"
              type="date"
              value={dateInputValue(filter.toDate)}
              onChange={(e) =>
                filter.setToDate(e.target.value ? parseDateOnly(e.target.value) : null)
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="filter-sort">Sort</Label>
            <div className="flex gap-2">
              <Select
                value={filter.sort}
                onValueChange={(value) => filter.setSort(value as SortOption)}
              >
                <SelectTrigger id="filter-sort">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Button
                variant="outline"
                size="icon"
                aria-label="Reset filters"
                onClick={() => filter.clearFilters()}
              >
                <RotateCcw />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {!isLoading && !isError ? (
        <div className="grid gap-4 sm:grid-cols-3">
          <TotalsTile
            label="Total income"
            value={formatCurrency(totals.income)}
            icon={ArrowUpRight}
            tone="success"
          />
          <TotalsTile
            label="Total expenditure"
            value={formatCurrency(totals.expenses)}
            icon={ArrowDownRight}
            tone="destructive"
          />
          <TotalsTile
            label="Net total"
            value={formatCurrency(totals.net)}
            icon={Wallet}
            tone={totals.net < 0 ? 'destructive' : totals.net > 0 ? 'success' : undefined}
          />
        </div>
      ) : null}

      {isLoading ? (
        <LoadingState label="Loading entries…" />
      ) : isError ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : entries.length === 0 ? (
        <EmptyState
          icon={FileSpreadsheet}
          title="No entries found"
          description="Adjust the filters, or add a new entry for this year."
          action={
            <Button onClick={() => navigate('/entries/add')}>
              <Plus />
              New entry
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="hidden md:table-cell">Account</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-[96px] text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {entries.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="num whitespace-nowrap">
                      {formatDateDMY(entry.date)}
                    </TableCell>
                    <TableCell className="max-w-[280px] truncate">
                      {entry.description || '—'}
                    </TableCell>
                    <TableCell className="hidden max-w-[200px] truncate md:table-cell">
                      {entry.accounts?.name ?? '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={entry.type === 'debit' ? 'success' : 'destructive'}>
                        {ENTRY_TYPE_LABELS[entry.type]}
                      </Badge>
                    </TableCell>
                    <TableCell
                      className={
                        entry.type === 'debit'
                          ? 'num text-right font-medium text-success'
                          : 'num text-right font-medium text-destructive'
                      }
                    >
                      {entry.type === 'debit' ? '+' : '−'}
                      {formatCurrency(entry.amount)}
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Edit entry"
                          onClick={() => navigate(`/entries/edit/${entry.id}`)}
                        >
                          <Pencil />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label="Delete entry"
                          onClick={() => setPendingDelete(entry)}
                        >
                          <Trash2 className="text-destructive" />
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

      {monthKeys.length > 0 ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Monthly totals</CardTitle>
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
                </TableRow>
              </TableHeader>
              <TableBody>
                {monthKeys.map((key) => {
                  const totals = monthlyTotals.totals[key];
                  return (
                    <TableRow key={key}>
                      <TableCell className="font-medium">{formatMonthKey(key)}</TableCell>
                      <TableCell className="num text-right">
                        {formatCurrency(totals.openingBalance)}
                      </TableCell>
                      <TableCell className="num text-right text-success">
                        {formatCurrency(totals.receipts)}
                      </TableCell>
                      <TableCell className="num text-right text-destructive">
                        {formatCurrency(totals.expenses)}
                      </TableCell>
                      <TableCell className="num text-right font-medium">
                        {formatCurrency(totals.balance)}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        onOpenChange={(open) => !open && setPendingDelete(null)}
        title="Delete entry?"
        description={
          pendingDelete
            ? `${formatDateDMY(pendingDelete.date)} · ${formatCurrency(pendingDelete.amount)} — this cannot be undone.`
            : undefined
        }
        confirmLabel="Delete"
        destructive
        loading={deleteEntry.isPending}
        onConfirm={() => void confirmDelete()}
      />

    </div>
  );
}

/** Compact KPI tile used for the filtered-list totals strip. */
function TotalsTile({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'success' | 'destructive';
}) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
        <Icon className="h-4 w-4 text-muted-foreground" />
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
