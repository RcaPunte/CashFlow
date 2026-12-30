import * as React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowDownRight, ArrowUpRight, FileSpreadsheet, FileText, Plus, Sliders, Wallet } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { formatCurrency } from '@/lib/format';
import { useAnnualChart } from './hooks';
import { chartTotals } from './monthlySummary';
import { AnnualChart } from './components/AnnualChart';
import { OpeningBalanceDialog } from './components/OpeningBalanceDialog';

/**
 * Port of `cash_book_dashboard.dart` — the KPI cards from `_DashboardSummaryCards`
 * plus the annual bar+line chart (`annualChartProvider`).
 *
 * The five KPIs mirror the Flutter labels exactly: Opening Balance, New Income,
 * Total Income (`opening + new income`), Expenses and Net Balance.
 */
export default function DashboardPage() {
  const year = useSelectedYear();
  const navigate = useNavigate();
  const chart = useAnnualChart(year);
  const [openingOpen, setOpeningOpen] = React.useState(false);

  const totals = React.useMemo(() => chartTotals(chart.items), [chart.items]);

  if (chart.isLoading) return <LoadingState label="Loading dashboard…" />;
  if (chart.isError) return <ErrorState error={chart.error} onRetry={chart.refetch} />;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cash book"
        description={`Overview for ${year}.`}
        actions={
          <>
            <Button variant="outline" onClick={() => setOpeningOpen(true)}>
              <Sliders />
              Opening balance
            </Button>
            <Button onClick={() => navigate('/entries/add')}>
              <Plus />
              New entry
            </Button>
          </>
        }
      />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi
          label="Opening balance"
          value={formatCurrency(totals.openingBalance)}
          icon={Wallet}
          hint="Manual, per year"
        />
        <Kpi
          label="New income"
          value={formatCurrency(totals.newReceipts)}
          icon={ArrowUpRight}
          tone="success"
        />
        <Kpi
          label="Total income"
          value={formatCurrency(totals.totalIncome)}
          icon={ArrowUpRight}
          tone="success"
        />
        <Kpi
          label="Expenses"
          value={formatCurrency(totals.totalExpenses)}
          icon={ArrowDownRight}
          tone="destructive"
        />
        <Kpi
          label="Net balance"
          value={formatCurrency(totals.netBalance)}
          icon={Wallet}
          tone={totals.netBalance >= 0 ? undefined : 'destructive'}
        />
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Annual movement ({year})</CardTitle>
        </CardHeader>
        <CardContent>
          <AnnualChart items={chart.items} />
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-3">
        <ActionCard
          to="/entries/add"
          title="New entry"
          description="Record a receipt or an expense."
          icon={Plus}
        />
        <ActionCard
          to="/cashbook"
          title="Cash book"
          description="Browse, filter and edit all entries."
          icon={FileText}
        />
        <ActionCard
          to="/reports"
          title="Reports"
          description="Month-by-month statements and exports."
          icon={FileSpreadsheet}
        />
      </div>

      <OpeningBalanceDialog open={openingOpen} onOpenChange={setOpeningOpen} />
    </div>
  );
}

function Kpi({
  label,
  value,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: 'success' | 'destructive';
  hint?: string;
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
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

function ActionCard({
  to,
  title,
  description,
  icon: Icon,
}: {
  to: string;
  title: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}) {
  return (
    <Link to={to} className="block">
      <Card className="h-full transition-colors hover:border-primary/50 hover:bg-accent/40">
        <CardHeader className="flex flex-row items-center gap-3 space-y-0 pb-1">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-secondary">
            <Icon className="h-4 w-4" />
          </span>
          <CardTitle className="text-base">{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">{description}</p>
        </CardContent>
      </Card>
    </Link>
  );
}
