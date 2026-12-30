import { ReportOrganisation } from '@/components/ReportOrganisation';
import { useOrganization } from '@/features/profile/organization';
import * as React from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { formatDateDMY } from '@/lib/date';
import { rootAccounts } from '@/features/accounts/accountTree';
import { useAccounts } from '@/features/accounts/hooks';
import { fetchOpeningBalance } from '@/features/cashbook/openingBalanceApi';
import { calendarPeriod } from './period';
import { useLedgerReportData } from './hooks';
import {
  buildLedgerReport,
  buildLedgerSummaryReport,
  type LedgerReportScope,
} from './ledgerReport';
import type { LedgerReportFormat } from './ledgerReportExport';

/** `summary` = one row per account with its totals; `detailed` = statements. */
type ReportKind = 'summary' | 'detailed';

/**
 * Ledger / A/C report export — always for the **selected year** (1 January to
 * 31 December), independent of the Ledger page's date filters.
 *
 * - **Summary**: one row per A/C (transactions, opening, receipts, expenses,
 *   closing — sub-accounts rolled into their parent A/C) + a Total row.
 * - **Detailed**: a full statement per A/C with every transaction and a
 *   running balance.
 *
 * Both accept **All accounts** or a single account (including its sub-accounts)
 * and export as PDF / Excel / CSV.
 */
export function LedgerReportExportDialog({
  open,
  onOpenChange,
  year,
  defaultAccountId = 'all',
  useYearBalance = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Report period = 1 January – 31 December of this year. */
  year: number;
  /** Root account id to preselect, or `'all'`. */
  defaultAccountId?: string;
  useYearBalance?: boolean;
}) {
  const [kind, setKind] = React.useState<ReportKind>('summary');
  const profile = useOrganization();
  const [organisation, setOrganisation] = React.useState<string>();
  const name = organisation ?? profile.name;
  const [scope, setScope] = React.useState<LedgerReportScope>(defaultAccountId);
  const [format, setFormat] = React.useState<LedgerReportFormat>('pdf');

  // The whole selected year — the Ledger page's from/to filter is ignored.
  const { from, to } = calendarPeriod(year);
  const accountsQuery = useAccounts(year);
  const reportQuery = useLedgerReportData(from, to, open, !useYearBalance);
  const accounts = React.useMemo(() => accountsQuery.data ?? [], [accountsQuery.data]);
  const options = React.useMemo(() => rootAccounts(accounts), [accounts]);

  const period = `${year} (${formatDateDMY(from)} – ${formatDateDMY(to)})`;
  const isLoading = reportQuery.isLoading || accountsQuery.isLoading;

  const [exporting, setExporting] = React.useState(false);
  const [exportFailed, setExportFailed] = React.useState(false);
  const loadFailed = reportQuery.isError || accountsQuery.isError;

  async function handleExport() {
    const data = reportQuery.data;
    if (!data) return;
    const inputs = {
      entries: data.entries,
      openingRows: data.openingRows,
      accounts,
      allAccounts: data.allAccounts,
      scope,
      from,
      to,
    };
    setExporting(true);
    setExportFailed(false);
    try {
      const [exports, yearOpening] = await Promise.all([
        import('./ledgerReportExport'),
        useYearBalance && scope === 'all' ? fetchOpeningBalance(year) : undefined,
      ]);
      const { exportLedgerReport, exportLedgerSummaryReport } = exports;
      const params = { ...inputs, yearOpening };
      if (kind === 'summary') {
        await exportLedgerSummaryReport(buildLedgerSummaryReport(params), format, name.trim());
      } else {
        await exportLedgerReport(buildLedgerReport(params), format, name.trim());
      }
      onOpenChange(false);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Export A/C report</DialogTitle>
          <DialogDescription>
            Report period is {period}. Each account includes its sub-accounts.
            {useYearBalance && (scope === 'all'
              ? ' The saved annual opening balance is included once in the total.'
              : ' Individual accounts start at zero and show only the selected year’s activity.')}
          </DialogDescription>
        </DialogHeader>
        <ReportOrganisation value={name} onChange={setOrganisation} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="ledger-report-kind">Report</Label>
            <Select value={kind} onValueChange={(value) => setKind(value as ReportKind)}>
              <SelectTrigger id="ledger-report-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="summary">Summary (one row per A/C)</SelectItem>
                <SelectItem value="detailed">Detailed (statements + transactions)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ledger-report-account">Account</Label>
            <Select value={scope} onValueChange={(value) => setScope(value)}>
              <SelectTrigger id="ledger-report-account">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All accounts</SelectItem>
                {options.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ledger-report-format">Format</Label>
            <Select value={format} onValueChange={(value) => setFormat(value as LedgerReportFormat)}>
              <SelectTrigger id="ledger-report-format">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="pdf">PDF</SelectItem>
                <SelectItem value="excel">Excel</SelectItem>
                <SelectItem value="csv">CSV</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {loadFailed ? (
          <p role="alert">Could not load the report. Refresh the page and try again.</p>
        ) : exportFailed ? (
          <p role="alert">Could not create the file. Try again or choose another format.</p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleExport}
            loading={isLoading || exporting}
            disabled={loadFailed || !reportQuery.data || !accountsQuery.data}
          >
            {!isLoading && !exporting && <Download />}
            {isLoading ? 'Loading…' : exporting ? 'Exporting…' : 'Export'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
