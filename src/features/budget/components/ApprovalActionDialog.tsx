import * as React from 'react';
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
import { Textarea } from '@/components/ui/textarea';
import { ACTION_LABELS, actionRequiresComment } from '../status';
import type { BudgetApprovalAction, BudgetStatus } from '@/types';

interface ApprovalActionDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  action: BudgetApprovalAction;
  currentStatus: BudgetStatus;
  loading?: boolean;
  /** Receives the trimmed comment (`undefined` when left blank). */
  onSubmit: (comment: string | undefined) => void;
}

/**
 * **Feature B** — the confirm/comment step for every approval transition.
 *
 * Replaces the Flutter detail kebab sheet, which only offered
 * Edit / Export PDF / Export Excel / Delete (project_docs.md §3.5.5).
 */
export function ApprovalActionDialog({
  open,
  onOpenChange,
  action,
  currentStatus,
  loading = false,
  onSubmit,
}: ApprovalActionDialogProps) {
  const [comment, setComment] = React.useState('');
  const [error, setError] = React.useState<string | null>(null);

  // No reset effect: the parent only mounts this dialog while an action is pending
  // (and keys it by action), so the initial state is already correct per action.
  const requiresComment = actionRequiresComment(action);

  function handleSubmit() {
    const trimmed = comment.trim();
    if (requiresComment && !trimmed) {
      setError('Please add a reason for rejecting this budget.');
      return;
    }
    onSubmit(trimmed || undefined);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{ACTION_LABELS[action]}</DialogTitle>
          <DialogDescription>
            The budget is currently <strong>{currentStatus}</strong>. This action is recorded in the
            approval history.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <Label htmlFor="approval-comment">
            Comment {requiresComment ? '' : '(optional)'}
          </Label>
          <Textarea
            id="approval-comment"
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder={
              action === 'approved'
                ? 'Approved as presented.'
                : action === 'rejected'
                  ? 'Reason for rejection'
                  : action === 'revised'
                    ? 'What changed?'
                    : 'Anything the approver should know'
            }
          />
          {error ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={loading}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            loading={loading}
            variant={action === 'rejected' ? 'destructive' : 'default'}
          >
            {ACTION_LABELS[action]}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
