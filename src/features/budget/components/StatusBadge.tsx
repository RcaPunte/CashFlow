import { Badge } from '@/components/ui/badge';
import { BUDGET_STATUS_LABELS } from '@/lib/constants';
import { statusBadgeVariant } from '../status';
import type { BudgetStatus } from '@/types';

/** Read-only status chip. The Flutter app only ever rendered this (project_docs.md §3.5.5). */
export function StatusBadge({ status, className }: { status: BudgetStatus; className?: string }) {
  return (
    <Badge variant={statusBadgeVariant(status)} className={className}>
      {BUDGET_STATUS_LABELS[status] ?? status}
    </Badge>
  );
}
