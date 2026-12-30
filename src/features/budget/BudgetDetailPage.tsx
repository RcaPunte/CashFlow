import { useReportDownload } from '@/hooks/useReportDownload';
import * as React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  FileSpreadsheet,
  FileText,
  MoreVertical,
  Pencil,
  Sliders,
  Trash2,
} from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { ErrorState, LoadingState } from '@/components/states';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useAuth } from '@/features/auth/AuthProvider';
import { deriveDisplayName } from '@/features/auth/authUtils';
import { BUDGET_TYPE_LABELS, YEAR_TYPE_LABELS } from '@/lib/constants';
import { formatCurrency, formatPercent } from '@/lib/format';
import { exportSheets } from '@/export/excel';
import { exportBudgetPdf } from '@/export/pdf';
import {
  useBudget,
  useBudgetApprovals,
  useBudgetItems,
  useDeleteBudget,
  useTransitionBudget,
  useUpdateBudget,
} from './hooks';
import { dateRange, yearLabel } from './budgetPeriod';
import { computeBudgetSummary, utilizationTone, variance } from './budgetItemCalc';
import { allowedActions, statusDescription } from './status';
import { StatusBadge } from './components/StatusBadge';
import { ApprovalTimeline } from './components/ApprovalTimeline';
import { ApprovalActionDialog } from './components/ApprovalActionDialog';
import type { BudgetApprovalAction, BudgetItem } from '@/types';

/**
 * Port of `budget/ui/budget_detail_screen.dart` **plus Feature B**.
 *
 * Flutter's kebab sheet only offered Edit / Export PDF / Export Excel / Delete
 * (project_docs.md §3.5.5). This screen adds the full approval workflow:
 * submit → approve | reject → revise, each writing `budgets.status` and appending
 * to `budget_approvals`.
 */
const EMPTY_ITEMS: BudgetItem[] = [];

export default function BudgetDetailPage() {
  const reportDownload = useReportDownload();
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();

  const budgetQuery = useBudget(id);
  const budget = budgetQuery.data ?? undefined;
  const itemsQuery = useBudgetItems(budget);
  const approvalsQuery = useBudgetApprovals(id);

  const updateBudget = useUpdateBudget();
  const deleteBudget = useDeleteBudget();
  const transition = useTransitionBudget();

  const [pendingAction, setPendingAction] = React.useState<BudgetApprovalAction | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = React.useState(false);
  const [openingOpen, setOpeningOpen] = React.useState(false);
  const [openingValue, setOpeningValue] = React.useState('');

  const items = itemsQuery.data ?? EMPTY_ITEMS;
  const summary = React.useMemo(() => computeBudgetSummary(items), [items]);
  const actions = budget ? allowedActions(budget.status) : [];

  React.useEffect(() => {
    if (openingOpen && budget) {
      setOpeningValue(budget.opening_balance != null ? String(budget.opening_balance) : '0');
    }
  }, [openingOpen, budget]);

  async function handleApprovalAction(comment: string | undefined) {
    if (!budget || !pendingAction) return;
    try {
      await transition.mutateAsync({
        budget,
        action: pendingAction,
        comment,
        approverName: deriveDisplayName(user),
      });
    } finally {
      setPendingAction(null);
    }
  }

  async function handleSaveOpeningBalance() {
    if (!budget) return;
    const parsed = Number(openingValue);
    if (openingValue.trim() === '' || !Number.isFinite(parsed)) return;
    try {
      await updateBudget.mutateAsync({
        id: budget.id,
        input: {
          name: budget.name,
          year: budget.year,
          year_type: budget.year_type,
          type: budget.type,
          status: budget.status,
          account_id: budget.account_id,
          notes: budget.notes,
          opening_balance: parsed,
        },
      });
      setOpeningOpen(false);
    } catch {
      // The mutation already surfaced a toast.
    }
  }

  function exportExcel(organisation: string) {
    if (!budget) return;
    exportSheets(
      [
        {
          name: 'Budget items',
          rows: [
            ['Account', 'Budgeted', 'Previous actual', 'Actual income', 'Actual expense', 'Variance'],
            ...items.map((item) => [
              item.account_name ?? item.account_id,
              item.budgeted_amount,
              item.previous_actual,
              item.actual_income ?? 0,
              item.actual_expense ?? 0,
              variance(item),
            ]),
            [],
            ['Total budgeted', summary.totalBudgeted],
            ['Total previous actual', summary.totalPrevious],
            ['Total actual expense', summary.totalActualExpense],
            ['Variance', summary.variance],
            ['Utilisation %', summary.utilizationPercent],
          ],
        },
      ],
      `cashflow-budget-${budget.name.replace(/[^\w-]+/g, '-').toLowerCase()}.xlsx`,
      organisation,
    );
  }

  async function exportPdf(organisation: string) {
    if (!budget) return;
    await exportBudgetPdf(budget, items, summary, organisation);
  }

  async function confirmDeleteBudget() {
    if (!id) return;
    try {
      await deleteBudget.mutateAsync(id);
      navigate('/budget');
    } finally {
      setConfirmDeleteOpen(false);
    }
  }


  if (budgetQuery.isLoading) return <LoadingState label="Loading budget…" />;
  if (budgetQuery.isError) {
    return <ErrorState error={budgetQuery.error} onRetry={() => void budgetQuery.refetch()} />;
  }
  if (!budget) {
    return (
      <ErrorState error={new Error('This budget no longer exists.')} />
    );
  }

  return (
    <div className="space-y-6">
      {reportDownload.dialog}
      <PageHeader
        title={budget.name}
        description={`${yearLabel(budget)} · ${dateRange(budget)} · ${YEAR_TYPE_LABELS[budget.year_type]} · ${BUDGET_TYPE_LABELS[budget.type]}`}
        actions={
          <>
            <Button variant="outline" onClick={() => navigate('/budget')}>
              <ArrowLeft />
              Back
            </Button>

            {/* Feature B — the approval transitions available for this status. */}
            {actions.map((action) => (
              <Button
                key={action}
                variant={action === 'rejected' ? 'destructive' : action === 'approved' ? 'success' : 'default'}
                onClick={() => setPendingAction(action)}
              >
                {action === 'submitted'
                  ? 'Submit'
                  : action === 'approved'
                    ? 'Approve'
                    : action === 'rejected'
                      ? 'Reject'
                      : 'Revise'}
              </Button>
            ))}

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" aria-label="More actions">
                  <MoreVertical />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => navigate(`/budget/edit/${budget.id}`)}>
                  <Pencil />
                  Edit budget
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setOpeningOpen(true)}>
                  <Sliders />
                  Edit opening balance
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => reportDownload.ask('Budget report (PDF)', exportPdf)}>
                  <FileText />
                  Export PDF
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => reportDownload.ask('Budget report (Excel)', exportExcel)}>
                  <FileSpreadsheet />
                  Export Excel
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem destructive onSelect={() => setConfirmDeleteOpen(true)}>
                  <Trash2 />
                  Delete budget
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-3 pt-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <StatusBadge status={budget.status} />
            <p className="text-sm text-muted-foreground">{statusDescription(budget.status)}</p>
          </div>
          {budget.approved_by && budget.approved_at ? (
            <p className="text-xs text-muted-foreground">
              Approved by {budget.approved_by} on{' '}
              {new Date(budget.approved_at).toLocaleDateString('en-IN')}
            </p>
          ) : null}
        </CardContent>
      </Card>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Total budgeted" value={formatCurrency(summary.totalBudgeted)} />
        <Stat label="Previous period actual" value={formatCurrency(summary.totalPrevious)} />
        <Stat
          label="Actual expense"
          value={formatCurrency(summary.totalActualExpense)}
          tone="destructive"
        />
        <Stat label="Actual income" value={formatCurrency(summary.totalActualIncome)} tone="success" />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Stat label="Opening balance" value={formatCurrency(budget.opening_balance ?? 0)} />
        <Stat
          label="Variance (actual − budgeted)"
          value={formatCurrency(summary.variance)}
          tone={summary.variance > 0 ? 'destructive' : 'success'}
        />
        <Stat
          label="Remaining balance"
          value={formatCurrency(summary.remainingBalance)}
          tone={summary.remainingBalance < 0 ? 'destructive' : undefined}
          hint={`${formatPercent(summary.utilizationPercent)} utilised`}
        />
      </div>

      {budget.notes ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Notes</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{budget.notes}</p>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Budget items</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {itemsQuery.isLoading ? (
            <LoadingState label="Loading budget items…" />
          ) : items.length === 0 ? (
            <p className="px-6 pb-6 text-sm text-muted-foreground">
              No accounts budgeted. Use “Edit budget” to add them.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Account</TableHead>
                  <TableHead className="text-right">Budgeted</TableHead>
                  <TableHead className="text-right">Previous</TableHead>
                  <TableHead className="text-right">Actual income</TableHead>
                  <TableHead className="text-right">Actual expense</TableHead>
                  <TableHead className="text-right">Variance</TableHead>
                  <TableHead className="text-right">Utilisation</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {items.map((item) => {
                  const percent =
                    item.budgeted_amount > 0
                      ? (item.actual_expense ?? 0) / item.budgeted_amount * 100
                      : 0;
                  const itemVariance = variance(item);
                  return (
                    <TableRow key={item.id}>
                      <TableCell className="font-medium">
                        {item.account_name ?? item.account_id}
                      </TableCell>
                      <TableCell className="num text-right">
                        {formatCurrency(item.budgeted_amount)}
                      </TableCell>
                      <TableCell className="num text-right text-muted-foreground">
                        {formatCurrency(item.previous_actual)}
                      </TableCell>
                      <TableCell className="num text-right text-success">
                        {formatCurrency(item.actual_income ?? 0)}
                      </TableCell>
                      <TableCell className="num text-right text-destructive">
                        {formatCurrency(item.actual_expense ?? 0)}
                      </TableCell>
                      <TableCell
                        className={
                          itemVariance > 0
                            ? 'num text-right font-medium text-destructive'
                            : 'num text-right font-medium text-success'
                        }
                      >
                        {formatCurrency(itemVariance)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant={utilizationTone(percent)}>{formatPercent(percent)}</Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Approval history</CardTitle>
        </CardHeader>
        <CardContent>
          {approvalsQuery.isLoading ? (
            <LoadingState label="Loading approval history…" />
          ) : (
            <ApprovalTimeline approvals={approvalsQuery.data ?? []} />
          )}
        </CardContent>
      </Card>

      {pendingAction ? (
        <ApprovalActionDialog
          key={pendingAction}
          open={pendingAction !== null}
          onOpenChange={(open) => !open && setPendingAction(null)}
          action={pendingAction}
          currentStatus={budget.status}
          loading={transition.isPending}
          onSubmit={(comment) => void handleApprovalAction(comment)}
        />
      ) : null}

      <Dialog open={openingOpen} onOpenChange={setOpeningOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Opening balance</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="budget-opening-balance">Amount (₹)</Label>
            <Input
              id="budget-opening-balance"
              type="number"
              step="0.01"
              value={openingValue}
              onChange={(e) => setOpeningValue(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              This is the budget&apos;s own opening balance (`budgets.opening_balance`) — not the
              year opening balance on the cash book.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpeningOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => void handleSaveOpeningBalance()}
              loading={updateBudget.isPending}
            >
              Save
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onOpenChange={setConfirmDeleteOpen}
        title="Delete budget?"
        description="The budget, its items and its approval history will all be removed. This cannot be undone."
        confirmLabel="Delete"
        destructive
        loading={deleteBudget.isPending}
        onConfirm={() => void confirmDeleteBudget()}
      />
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
  hint,
}: {
  label: string;
  value: string;
  tone?: 'success' | 'destructive';
  hint?: string;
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
        {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
      </CardContent>
    </Card>
  );
}

