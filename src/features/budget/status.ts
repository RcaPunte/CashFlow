import type { BudgetApprovalAction, BudgetStatus } from '@/types';

/**
 * **Feature B — the budget approval state machine.**
 *
 * Net-new in the React port: `BudgetStatus` (`budget_model.dart:47`) and the
 * `BudgetApproval` model exist in Flutter but nothing ever writes them — there is
 * no `budget_approvals` insert and no `budgets.status` transition anywhere in
 * `lib/` (project_docs.md §3.5.5, §4.5, §10 #19). The tables and their RLS
 * policies already exist, so the whole workflow runs client-side.
 *
 *   draft ──submit──▶ submitted ──approve──▶ approved
 *                        │  ▲                   │
 *                        │  └────revise──────────┘
 *                        └──reject──▶ rejected ──revise──▶ draft
 */
export const ALLOWED_TRANSITIONS: Record<BudgetStatus, BudgetApprovalAction[]> = {
  draft: ['submitted'],
  submitted: ['approved', 'rejected'],
  approved: ['revised'],
  rejected: ['revised'],
};

/** The status a budget lands in after each action. `revised` re-opens the draft. */
export const ACTION_RESULT_STATUS: Record<BudgetApprovalAction, BudgetStatus> = {
  submitted: 'submitted',
  approved: 'approved',
  rejected: 'rejected',
  revised: 'draft',
};

export const ACTION_LABELS: Record<BudgetApprovalAction, string> = {
  submitted: 'Submit for approval',
  approved: 'Approve',
  rejected: 'Reject',
  revised: 'Revise',
};

/** Present-tense labels for the audit timeline. */
export const ACTION_PAST_LABELS: Record<BudgetApprovalAction, string> = {
  submitted: 'Submitted for approval',
  approved: 'Approved',
  rejected: 'Rejected',
  revised: 'Revised',
};

export function allowedActions(status: BudgetStatus): BudgetApprovalAction[] {
  return ALLOWED_TRANSITIONS[status] ?? [];
}

export function canTransition(from: BudgetStatus, action: BudgetApprovalAction): boolean {
  return allowedActions(from).includes(action);
}

/** Target status for a transition, or `null` when the transition is illegal. */
export function nextStatus(
  from: BudgetStatus,
  action: BudgetApprovalAction,
): BudgetStatus | null {
  if (!canTransition(from, action)) return null;
  return ACTION_RESULT_STATUS[action];
}

/** Whether an action should ask the user for a comment. */
export function actionRequiresComment(action: BudgetApprovalAction): boolean {
  return action === 'rejected';
}

export function statusBadgeVariant(
  status: BudgetStatus,
): 'muted' | 'warning' | 'success' | 'destructive' {
  switch (status) {
    case 'approved':
      return 'success';
    case 'submitted':
      return 'warning';
    case 'rejected':
      return 'destructive';
    case 'draft':
    default:
      return 'muted';
  }
}

export function statusDescription(status: BudgetStatus): string {
  switch (status) {
    case 'draft':
      return 'Still being prepared — submit it for approval when ready.';
    case 'submitted':
      return 'Awaiting a decision. It can be approved or rejected.';
    case 'approved':
      return 'Approved and locked in. Revision re-opens it as a draft.';
    case 'rejected':
      return 'Rejected. Revision re-opens it as a draft so it can be resubmitted.';
  }
}
