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
import { useAccounts } from '@/features/accounts/hooks';
import { MONTH_LABELS_LONG } from '@/lib/date';
import { useEntries, useOpeningBalance } from '../hooks';
import { buildMonthlyReport, type MonthlyReportScope } from './monthlyReport';
import { exportMonthlyReport, type MonthlyReportFormat } from './monthlyReportExport';

/**
 * Month-picker export for the monthly cash book report. The month select offers
 * every month of the year plus **All months** (`scope: 'all'` → Jan–Dec with
 * the running opening/closing chain); the format select picks PDF / Excel / CSV.
 */
export function MonthlyReportExportDialog({
  open,
  onOpenChange,
  year,
  defaultScope = 'all',
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  defaultScope?: MonthlyReportScope;
}) {
  const profile = useOrganization();
  const [organisation, setOrganisation] = React.useState<string>();
  const name = organisation ?? profile.name;
  const [scope, setScope] = React.useState<MonthlyReportScope>(defaultScope);
  const [format, setFormat] = React.useState<MonthlyReportFormat>('pdf');

  const entriesQuery = useEntries(year);
  const openingQuery = useOpeningBalance(year);
  const accountsQuery = useAccounts(year);

  const accountNames = React.useMemo(() => {
    const map: Record<string, string> = {};
    for (const account of accountsQuery.data ?? []) map[account.id] = account.name;
    return map;
  }, [accountsQuery.data]);

  const isLoading = entriesQuery.isLoading || openingQuery.isLoading;

  function handleOpenChange(next: boolean) {
    if (!next) {
      // Reset the form so the next open starts from the caller's default again.
      setFailed(false);
      setOrganisation(undefined);
      setScope(defaultScope);
      setFormat('pdf');
    }
    onOpenChange(next);
  }

  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);

  async function handleExport() {
    const report = buildMonthlyReport({
      entries: entriesQuery.data ?? [],
      yearOpeningBalance: openingQuery.data ?? 0,
      year,
      scope,
      accountNames,
    });
    setBusy(true);
    setFailed(false);
    try {
      await exportMonthlyReport(report, format, name.trim());
      handleOpenChange(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Export monthly report</DialogTitle>
          <DialogDescription>
            Export a single month or all months of {year} as PDF, Excel or CSV.
          </DialogDescription>
        </DialogHeader>
        <ReportOrganisation value={name} onChange={setOrganisation} />

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="monthly-export-month">Month</Label>
            <Select
              value={scope === 'all' ? 'all' : String(scope)}
              onValueChange={(value) => setScope(value === 'all' ? 'all' : Number(value))}
            >
              <SelectTrigger id="monthly-export-month">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All months (Jan – Dec {year})</SelectItem>
                {MONTH_LABELS_LONG.map((label, index) => (
                  <SelectItem key={label} value={String(index + 1)}>
                    {label} {year}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="monthly-export-format">Format</Label>
            <Select value={format} onValueChange={(value) => setFormat(value as MonthlyReportFormat)}>
              <SelectTrigger id="monthly-export-format">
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

        {failed && <p role="alert">Could not create the report. Please try again.</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => handleOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={handleExport} disabled={isLoading || busy}>
            <Download />
            Export
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
