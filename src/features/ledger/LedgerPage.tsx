import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Download, FileSpreadsheet, FileText, RefreshCw } from 'lucide-react';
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
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { dateInputValue, monthKey, parseDateOnly, formatDateDMY } from '@/lib/date';
import { formatCurrency, formatMonthKey } from '@/lib/format';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { ENTRY_TYPE_LABELS } from '@/lib/constants';
import { exportSheets } from '@/export/excel';
import { exportCsv, csvFilename } from '@/export/csv';
import { exportLedgerPdf } from '@/export/pdf';
import { defaultLedgerFilters, useLedger, useLedgerAccountOptions, withRunningBalance } from './hooks';
import type { LedgerRow } from './hooks';
import { LedgerReportExportDialog } from './LedgerReportExportDialog';

/**
 * Port of `ledger/ui/ledger_screen.dart` — account filter (with sub-account
 * roll-up), date range, grouped/flat view, sort order, opening balance and a
 * running balance per row.
 *
 * The Export menu downloads the rows currently on screen; **A/C report…** opens
 * the account-wise Ledger / A/C report (all accounts or one account) for the
 * **selected year** (1 January – 31 December).
 */
export default function LedgerPage() {
  const year = useSelectedYear();
  return <YearLedger key={year} year={year} />;
}

function YearLedger({ year }: { year: number }) {
  const reportDownload = useReportDownload();
  const navigate = useNavigate();
  const [filters, setFilters] = React.useState(() => defaultLedgerFilters(year));
  const [reportOpen, setReportOpen] = React.useState(false);
  const ledger = useLedger(filters);
  const accounts = useLedgerAccountOptions();

  const { rows, closing, totalReceipts, totalExpenses } = React.useMemo(
    () => withRunningBalance(ledger.data?.entries ?? [], ledger.data?.openingBalance ?? 0, filters.sortOrder),
    [ledger.data, filters.sortOrder],
  );

  const selectedAccountName =
    filters.accountId === ''
      ? 'All Accounts'
      : (accounts.options.find((a) => a.id === filters.accountId)?.name ?? 'Account');

  const subtitle = `${selectedAccountName} · ${formatDateDMY(filters.from)} – ${formatDateDMY(filters.to)}`;

  function handleExportPdf(organisation: string) {
    if (!ledger.data) return;
    return exportLedgerPdf({
      title: 'Ledger statement',
      subtitle,
      openingBalance: ledger.data.openingBalance,
      entries: ledger.data.entries,
    }, organisation);
  }

  function handleExportExcel(organisation: string) {
    if (!ledger.data) return;
    exportSheets(
      [
        {
          name: 'Ledger',
          rows: [
            ['Ledger statement', subtitle],
            ['Opening balance', ledger.data.openingBalance],
            [],
            ['Date', 'Account', 'Description', 'Type', 'Amount', 'Balance'],
            ...rows.map((row) => [
              row.entry.date,
              row.entry.accounts?.name ?? '',
              row.entry.description ?? '',
              ENTRY_TYPE_LABELS[row.entry.type],
              row.entry.type === 'debit' ? row.entry.amount : -row.entry.amount,
              row.running,
            ]),
          ],
        },
      ],
      'cashflow-ledger.xlsx',
      organisation,
    );
  }

  function handleExportCsv(organisation: string) {
    if (!ledger.data) return;
    exportCsv(
      [
        ['Date', 'Account', 'Description', 'Type', 'Amount', 'Balance'],
        ...rows.map((row) => [
          row.entry.date,
          row.entry.accounts?.name ?? '',
          row.entry.description ?? '',
          ENTRY_TYPE_LABELS[row.entry.type],
          row.entry.type === 'debit' ? row.entry.amount : -row.entry.amount,
          row.running,
        ]),
      ],
      csvFilename('cashflow-ledger'),
      organisation,
    );
  }

  return (
    <div className="space-y-6">
      {reportDownload.dialog}
      <PageHeader
        title="Ledger"
        description={subtitle}
        actions={
          <>
            <Button variant="outline" onClick={() => void ledger.refetch()}>
              <RefreshCw />
              Refresh
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button>
                  <Download />
                  Export
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => reportDownload.ask('Ledger report (PDF)', handleExportPdf)}>
                  <FileText />
                  PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => reportDownload.ask('Ledger report (Excel)', handleExportExcel)}>
                  <FileSpreadsheet />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => reportDownload.ask('Ledger report (CSV)', handleExportCsv)}>
                  <FileSpreadsheet />
                  CSV
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setReportOpen(true)}>
                  <BookOpen />
                  A/C report…
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Filters</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <div className="space-y-1.5">
            <Label htmlFor="ledger-account">Account</Label>
            <Select
              value={filters.accountId === '' ? 'all' : filters.accountId}
              onValueChange={(value) =>
                setFilters((prev) => ({ ...prev, accountId: value === 'all' ? '' : value }))
              }
            >
              <SelectTrigger id="ledger-account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Accounts</SelectItem>
                {accounts.options.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ledger-from">From</Label>
            <Input
              id="ledger-from"
              type="date"
              value={dateInputValue(filters.from)}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  from: e.target.value ? parseDateOnly(e.target.value) : prev.from,
                }))
              }
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ledger-to">To</Label>
            <Input
              id="ledger-to"
              type="date"
              value={dateInputValue(filters.to)}
              onChange={(e) =>
                setFilters((prev) => ({
                  ...prev,
                  to: e.target.value ? parseDateOnly(e.target.value) : prev.to,
                }))
              }
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>View</Label>
              <Tabs
                value={filters.viewMode}
                onValueChange={(value) =>
                  setFilters((prev) => ({ ...prev, viewMode: value as 'grouped' | 'flat' }))
                }
              >
                <TabsList className="w-full">
                  <TabsTrigger value="flat" className="flex-1">
                    Flat
                  </TabsTrigger>
                  <TabsTrigger value="grouped" className="flex-1">
                    Grouped
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
            <div className="space-y-1.5">
              <Label>Order</Label>
              <Tabs
                value={filters.sortOrder}
                onValueChange={(value) =>
                  setFilters((prev) => ({ ...prev, sortOrder: value as 'newest' | 'oldest' }))
                }
              >
                <TabsList className="w-full">
                  <TabsTrigger value="newest" className="flex-1">
                    Newest
                  </TabsTrigger>
                  <TabsTrigger value="oldest" className="flex-1">
                    Oldest
                  </TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Opening balance" value={formatCurrency(ledger.data?.openingBalance ?? 0)} />
        <Stat label="Receipts" value={formatCurrency(totalReceipts)} tone="success" />
        <Stat label="Expenses" value={formatCurrency(totalExpenses)} tone="destructive" />
        <Stat label="Closing balance" value={formatCurrency(closing)} />
      </div>

      {ledger.isLoading ? (
        <LoadingState label="Loading ledger…" />
      ) : ledger.isError ? (
        <ErrorState error={ledger.error} onRetry={() => void ledger.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No entries in this range"
          description="Try widening the date range or choosing a different account."
        />
      ) : filters.viewMode === 'grouped' ? (
        <GroupedLedger rows={rows} onOpen={(id) => navigate(`/ledger/detail/${id}`)} />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {rows.length} {rows.length === 1 ? 'entry' : 'entries'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <LedgerTable rows={rows} onOpen={(id) => navigate(`/ledger/detail/${id}`)} />
          </CardContent>
        </Card>
      )}

      {reportOpen && (
        <LedgerReportExportDialog
          open
          onOpenChange={setReportOpen}
          year={year}
          defaultAccountId={filters.accountId || 'all'}
        />
      )}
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

interface ResultsProps {
  rows: LedgerRow[];
  onOpen: (entryId: string) => void;
}

/** Flat ledger table with a running balance column (`ledger_row.dart`). */
function LedgerTable({ rows, onOpen }: ResultsProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Date</TableHead>
          <TableHead>Account</TableHead>
          <TableHead>Description</TableHead>
          <TableHead className="text-right">Receipt</TableHead>
          <TableHead className="text-right">Expense</TableHead>
          <TableHead className="text-right">Balance</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow
            key={row.entry.id}
            className="cursor-pointer"
            onClick={() => onOpen(row.entry.id)}
          >
            <TableCell className="num whitespace-nowrap">{formatDateDMY(row.entry.date)}</TableCell>
            <TableCell className="max-w-[180px] truncate">{row.entry.accounts?.name ?? '—'}</TableCell>
            <TableCell className="max-w-[260px] truncate">{row.entry.description || '—'}</TableCell>
            <TableCell className="num text-right text-success">
              {row.entry.type === 'debit' ? formatCurrency(row.entry.amount) : ''}
            </TableCell>
            <TableCell className="num text-right text-destructive">
              {row.entry.type === 'credit' ? formatCurrency(row.entry.amount) : ''}
            </TableCell>
            <TableCell className="num text-right font-medium">{formatCurrency(row.running)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** Month-by-month grouping of the same rows. */
function GroupedLedger({ rows, onOpen }: ResultsProps) {
  const groups = React.useMemo(() => {
    const map = new Map<string, LedgerRow[]>();
    for (const row of rows) {
      const key = monthKey(parseDateOnly(row.entry.date));
      const bucket = map.get(key);
      if (bucket) bucket.push(row);
      else map.set(key, [row]);
    }
    return Array.from(map.entries());
  }, [rows]);

  return (
    <div className="space-y-4">
      {groups.map(([key, groupRows]) => (
        <Card key={key}>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              {formatMonthKey(key)}
              <Badge variant="muted">{groupRows.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <LedgerTable rows={groupRows} onOpen={onOpen} />
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
