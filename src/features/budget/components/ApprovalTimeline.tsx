import type { ComponentType } from 'react';
import { CheckCircle2, FileEdit, RotateCcw, Send, XCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ACTION_PAST_LABELS } from '../status';
import type { BudgetApproval, BudgetApprovalAction } from '@/types';

const ICONS: Record<BudgetApprovalAction, ComponentType<{ className?: string }>> = {
  submitted: Send,
  approved: CheckCircle2,
  rejected: XCircle,
  revised: RotateCcw,
};

const TONES: Record<BudgetApprovalAction, string> = {
  submitted: 'bg-primary/10 text-primary',
  approved: 'bg-success/15 text-success',
  rejected: 'bg-destructive/15 text-destructive',
  revised: 'bg-muted text-muted-foreground',
};

/**
 * **Feature B** — the approval audit trail.
 *
 * Reads `budget_approvals ORDER BY created_at` (project_docs.md §4.5, P1).
 */
export function ApprovalTimeline({ approvals }: { approvals: readonly BudgetApproval[] }) {
  if (approvals.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No approval activity yet. Submit this budget to start the workflow.
      </p>
    );
  }

  return (
    <ol className="space-y-4">
      {approvals.map((approval) => {
        const Icon = ICONS[approval.action] ?? FileEdit;
        return (
          <li key={approval.id} className="flex gap-3">
            <span
              className={cn(
                'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
                TONES[approval.action] ?? 'bg-muted text-muted-foreground',
              )}
            >
              <Icon className="h-3.5 w-3.5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {ACTION_PAST_LABELS[approval.action] ?? approval.action}
              </p>
              {approval.comment ? (
                <p className="mt-0.5 text-sm text-muted-foreground">“{approval.comment}”</p>
              ) : null}
              <p className="mt-0.5 text-xs text-muted-foreground">
                {new Date(approval.created_at).toLocaleString('en-IN')}
              </p>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
