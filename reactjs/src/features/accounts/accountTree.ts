import type { Account, AccountNode, AccountTotals } from '@/types';

/**
 * Port of `buildAccountTree` (`account_controller.dart`).
 *
 * Groups accounts by `parent_account_id` — **not** `parent_id`, a column that
 * does not exist (project_docs.md §3.3.1 #1). The `null` bucket holds the roots.
 */
export function buildAccountTree(accounts: readonly Account[]): Map<string | null, Account[]> {
  const tree = new Map<string | null, Account[]>();
  for (const account of accounts) {
    const parent = account.parent_account_id ?? null;
    const bucket = tree.get(parent);
    if (bucket) bucket.push(account);
    else tree.set(parent, [account]);
  }
  return tree;
}

/** Nested form of the tree, with depth, for the recursive disclosure UI. */
export function buildAccountNodes(accounts: readonly Account[]): AccountNode[] {
  const tree = buildAccountTree(accounts);

  const build = (parent: string | null, depth: number): AccountNode[] =>
    (tree.get(parent) ?? []).map((account) => ({
      account,
      depth,
      children: build(account.id, depth + 1),
    }));

  return build(null, 0);
}

/** Every descendant id of `accountId`, excluding the account itself. */
export function descendantIds(accounts: readonly Account[], accountId: string): string[] {
  const tree = buildAccountTree(accounts);
  const out: string[] = [];
  const walk = (id: string) => {
    for (const child of tree.get(id) ?? []) {
      out.push(child.id);
      walk(child.id);
    }
  };
  walk(accountId);
  return out;
}

/** `accountId` plus all of its descendants (the ledger's `account_id = in([...])`). */
export function selfAndDescendantIds(accounts: readonly Account[], accountId: string): string[] {
  return [accountId, ...descendantIds(accounts, accountId)];
}

/**
 * Port of `accountTotalsProvider` (`account_total_provider.dart`).
 *
 * `rawTotals` are per-account `{ in, out }` sums straight from `entries`.
 * A parent that has children gets its totals **replaced** by the recursive sum of
 * its children — the Flutter code overwrites rather than adds, so a parent's own
 * direct entries are dropped from the aggregate. Kept identical for parity.
 */
export function aggregateTotals(
  accounts: readonly Account[],
  rawTotals: Readonly<Record<string, AccountTotals>>,
): Record<string, AccountTotals> {
  const tree = buildAccountTree(accounts);
  const aggregated: Record<string, AccountTotals> = {};
  for (const [accountId, totals] of Object.entries(rawTotals)) {
    aggregated[accountId] = { in: totals.in ?? 0, out: totals.out ?? 0 };
  }

  const sumChildren = (parentId: string): AccountTotals => {
    let totalsIn = 0;
    let totalsOut = 0;
    for (const child of tree.get(parentId) ?? []) {
      const own = aggregated[child.id];
      if (own) {
        totalsIn += own.in;
        totalsOut += own.out;
      }
      const grandchildren = sumChildren(child.id);
      totalsIn += grandchildren.in;
      totalsOut += grandchildren.out;
    }
    return { in: totalsIn, out: totalsOut };
  };

  for (const account of accounts) {
    if (tree.has(account.id)) {
      const childTotals = sumChildren(account.id);
      aggregated[account.id] = { in: childTotals.in, out: childTotals.out };
    }
  }

  for (const account of accounts) {
    if (!aggregated[account.id]) aggregated[account.id] = { in: 0, out: 0 };
  }

  return aggregated;
}

/** Flattened, depth-annotated options for `<Select>` controls (entry/ledger forms). */
export function flattenAccountOptions(
  accounts: readonly Account[],
): { id: string; label: string; depth: number }[] {
  const out: { id: string; label: string; depth: number }[] = [];
  const walk = (nodes: AccountNode[]) => {
    for (const node of nodes) {
      out.push({ id: node.account.id, label: node.account.name, depth: node.depth });
      walk(node.children);
    }
  };
  walk(buildAccountNodes(accounts));
  return out;
}

/** Root-level accounts only, `name` ascending — used by the ledger dropdown. */
export function rootAccounts(accounts: readonly Account[]): Account[] {
  return accounts
    .filter((a) => a.parent_account_id == null)
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Parent first, then alphabetical by name — mirrors `accountsListProvider`. */
export function sortAccountsForList(accounts: readonly Account[]): Account[] {
  return accounts.slice().sort((a, b) => {
    if (a.parent_account_id == null && b.parent_account_id != null) return -1;
    if (a.parent_account_id != null && b.parent_account_id == null) return 1;
    return a.name.localeCompare(b.name);
  });
}
