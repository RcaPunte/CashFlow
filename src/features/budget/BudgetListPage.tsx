import { useNavigate } from 'react-router-dom';
import { Plus, Target } from 'lucide-react';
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
import { BUDGET_TYPE_LABELS, YEAR_TYPE_LABELS } from '@/lib/constants';
import { formatCurrency } from '@/lib/format';
import { dateRange, yearLabel } from './budgetPeriod';
import { useBudgets } from './hooks';
import { StatusBadge } from './components/StatusBadge';

/**
 * Port of `budget/ui/budget_list_screen.dart` — every budget (all years), newest
 * first, with its status badge and period.
 */
export default function BudgetListPage() {
  const navigate = useNavigate();
  const budgetsQuery = useBudgets();

  const budgets = budgetsQuery.data ?? [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Budgets"
        description="Annual and supplementary budgets with the approval workflow."
        actions={
          <Button onClick={() => navigate('/budget/add')}>
            <Plus />
            New budget
          </Button>
        }
      />

      {budgetsQuery.isLoading ? (
        <LoadingState label="Loading budgets…" />
      ) : budgetsQuery.isError ? (
        <ErrorState error={budgetsQuery.error} onRetry={() => void budgetsQuery.refetch()} />
      ) : budgets.length === 0 ? (
        <EmptyState
          icon={Target}
          title="No budgets yet"
          description="Create one to plan and track a period's income and expenses."
          action={
            <Button onClick={() => navigate('/budget/add')}>
              <Plus />
              New budget
            </Button>
          }
        />
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {budgets.length} {budgets.length === 1 ? 'budget' : 'budgets'}
            </CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead className="hidden md:table-cell">Type</TableHead>
                  <TableHead className="hidden lg:table-cell">Account</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Opening</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {budgets.map((budget) => (
                  <TableRow
                    key={budget.id}
                    className="cursor-pointer"
                    onClick={() => navigate(`/budget/detail/${budget.id}`)}
                  >
                    <TableCell className="font-medium">{budget.name}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      <span className="font-medium">{yearLabel(budget)}</span>
                      <span className="block text-xs text-muted-foreground">
                        {dateRange(budget)} · {YEAR_TYPE_LABELS[budget.year_type]}
                      </span>
                    </TableCell>
                    <TableCell className="hidden md:table-cell">
                      {BUDGET_TYPE_LABELS[budget.type]}
                    </TableCell>
                    <TableCell className="hidden max-w-[180px] truncate lg:table-cell">
                      {budget.account_name ?? budget.accounts?.name ?? 'Org-wide'}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={budget.status} />
                    </TableCell>
                    <TableCell className="num text-right">
                      {formatCurrency(budget.opening_balance ?? 0)}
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
