import { describe, expect, it } from 'vitest';
import {
  ACTION_RESULT_STATUS,
  allowedActions,
  canTransition,
  nextStatus,
  statusBadgeVariant,
} from './status';
import type { BudgetApprovalAction, BudgetStatus } from '@/types';

describe('budget approval state machine (Feature B)', () => {
  it('draft can only be submitted', () => {
    expect(allowedActions('draft')).toEqual(['submitted']);
    expect(canTransition('draft', 'approved')).toBe(false);
    expect(nextStatus('draft', 'approved')).toBeNull();
  });

  it('submitted can be approved or rejected', () => {
    expect(allowedActions('submitted').sort()).toEqual(['approved', 'rejected']);
    expect(nextStatus('submitted', 'approved')).toBe('approved');
    expect(nextStatus('submitted', 'rejected')).toBe('rejected');
  });

  it('approved and rejected both reopen as a draft on revise', () => {
    expect(nextStatus('approved', 'revised')).toBe('draft');
    expect(nextStatus('rejected', 'revised')).toBe('draft');
    expect(canTransition('approved', 'submitted')).toBe(false);
  });

  it('each action maps to exactly one resulting status', () => {
    const actionToStatus: Record<BudgetApprovalAction, BudgetStatus> = {
      submitted: 'submitted',
      approved: 'approved',
      rejected: 'rejected',
      revised: 'draft',
    };
    expect(ACTION_RESULT_STATUS).toEqual(actionToStatus);
  });
});

describe('statusBadgeVariant', () => {
  it('maps each status to a badge tone', () => {
    expect(statusBadgeVariant('draft')).toBe('muted');
    expect(statusBadgeVariant('submitted')).toBe('warning');
    expect(statusBadgeVariant('approved')).toBe('success');
    expect(statusBadgeVariant('rejected')).toBe('destructive');
  });
});
