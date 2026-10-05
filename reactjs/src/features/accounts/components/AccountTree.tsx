import { ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ACCOUNT_TYPE_LABELS, LIMIT_PERIOD_LABELS } from '@/lib/constants';
import { formatCurrency } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Account, AccountNode, AccountTotals } from '@/types';

interface AccountTreeProps {
  nodes: AccountNode[];
  totals: Record<string, AccountTotals>;
  expanded: Set<string>;
  onToggle: (id: string) => void;
  onEdit: (account: Account) => void;
  onDelete: (account: Account) => void;
  onAddChild: (parent: Account) => void;
}

/**
 * Port of `ac_tree.dart` — a recursive disclosure list grouped by
 * `parent_account_id` (never `parent_id`, project_docs.md §3.3.1 #1).
 */
export function AccountTree(props: AccountTreeProps) {
  if (props.nodes.length === 0) return null;
  return (
    <ul className="divide-y">
      {props.nodes.map((node) => (
        <AccountRow key={node.account.id} node={node} {...props} />
      ))}
    </ul>
  );
}

function AccountRow({
  node,
  totals,
  expanded,
  onToggle,
  onEdit,
  onDelete,
  onAddChild,
}: Omit<AccountTreeProps, 'nodes'> & { node: AccountNode }) {
  const { account, children, depth } = node;
  const hasChildren = children.length > 0;
  const isOpen = expanded.has(account.id);
  const accountTotals = totals[account.id] ?? { in: 0, out: 0 };

  return (
    <li>
      <div
        className="flex flex-wrap items-center gap-2 px-2 py-2.5 transition-colors hover:bg-muted/50"
        style={{ paddingLeft: `${depth * 20 + 8}px` }}
      >
        <button
          type="button"
          aria-label={hasChildren ? (isOpen ? 'Collapse' : 'Expand') : undefined}
          aria-expanded={hasChildren ? isOpen : undefined}
          onClick={() => hasChildren && onToggle(account.id)}
          className={cn(
            'flex h-6 w-6 shrink-0 items-center justify-center rounded-md',
            hasChildren ? 'hover:bg-accent' : 'cursor-default',
          )}
        >
          {hasChildren ? (
            <ChevronRight
              className={cn('h-4 w-4 transition-transform', isOpen && 'rotate-90')}
            />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/40" />
          )}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate font-medium">{account.name}</span>
            <Badge variant="muted">{ACCOUNT_TYPE_LABELS[account.account_type] ?? account.account_type}</Badge>
            {account.limit_amount != null ? (
              <Badge variant="outline" className="num">
                {formatCurrency(account.limit_amount)}
                {account.limit_period ? ` / ${LIMIT_PERIOD_LABELS[account.limit_period]}` : ''}
              </Badge>
            ) : null}
          </div>
          {account.description ? (
            <p className="truncate text-xs text-muted-foreground">{account.description}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-4 text-sm">
          <span className="num text-success" title="Money in (debit)">
            +{formatCurrency(accountTotals.in)}
          </span>
          <span className="num text-destructive" title="Money out (credit)">
            −{formatCurrency(accountTotals.out)}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Add sub-account to ${account.name}`}
            onClick={() => onAddChild(account)}
          >
            <Plus />
          </Button>
          <Button variant="ghost" size="icon" aria-label={`Edit ${account.name}`} onClick={() => onEdit(account)}>
            <Pencil />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Delete ${account.name}`}
            onClick={() => onDelete(account)}
          >
            <Trash2 className="text-destructive" />
          </Button>
        </div>
      </div>

      {hasChildren && isOpen ? (
        <ul className="divide-y border-t">
          {children.map((child) => (
            <AccountRow
              key={child.account.id}
              node={child}
              totals={totals}
              expanded={expanded}
              onToggle={onToggle}
              onEdit={onEdit}
              onDelete={onDelete}
              onAddChild={onAddChild}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** Expand every node that has children (initial state). */
export function defaultExpanded(nodes: AccountNode[]): Set<string> {
  const ids = new Set<string>();
  const walk = (list: AccountNode[]) => {
    for (const node of list) {
      if (node.children.length > 0) {
        ids.add(node.account.id);
        walk(node.children);
      }
    }
  };
  walk(nodes);
  return ids;
}

export { AccountTree as default };
