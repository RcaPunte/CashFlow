import { describe, expect, it } from 'vitest';
import {
  aggregateTotals,
  buildAccountNodes,
  buildAccountTree,
  descendantIds,
  flattenAccountOptions,
  rootAccounts,
  selfAndDescendantIds,
  sortAccountsForList,
} from './accountTree';
import type { Account } from '@/types';

function account(id: string, name: string, parent: string | null = null): Account {
  return {
    id,
    name,
    account_type: 'custom',
    parent_account_id: parent,
    year: 2025,
    user_id: 'user-1',
  };
}

describe('buildAccountTree', () => {
  it('groups by parent_account_id and keeps roots under null', () => {
    const accounts = [
      account('p', 'Parent'),
      account('c1', 'Child 1', 'p'),
      account('c2', 'Child 2', 'p'),
    ];
    const tree = buildAccountTree(accounts);
    expect(tree.get(null)?.map((a) => a.id)).toEqual(['p']);
    expect(tree.get('p')?.map((a) => a.id)).toEqual(['c1', 'c2']);
  });
});

describe('buildAccountNodes', () => {
  it('nests children with a depth counter', () => {
    const nodes = buildAccountNodes([
      account('p', 'Parent'),
      account('c', 'Child', 'p'),
      account('g', 'Grandchild', 'c'),
    ]);

    expect(nodes).toHaveLength(1);
    expect(nodes[0].depth).toBe(0);
    expect(nodes[0].children[0].depth).toBe(1);
    expect(nodes[0].children[0].children[0].depth).toBe(2);
  });
});

describe('descendantIds / selfAndDescendantIds', () => {
  const accounts = [
    account('p', 'Parent'),
    account('c', 'Child', 'p'),
    account('g', 'Grandchild', 'c'),
    account('other', 'Other'),
  ];

  it('walks the whole subtree', () => {
    expect(descendantIds(accounts, 'p').sort()).toEqual(['c', 'g']);
    expect(selfAndDescendantIds(accounts, 'p').sort()).toEqual(['c', 'g', 'p']);
    expect(descendantIds(accounts, 'other')).toEqual([]);
  });
});

describe('aggregateTotals (accountTotalsProvider)', () => {
  it('replaces a parent total with the recursive sum of its children', () => {
    const accounts = [
      account('p', 'Parent'),
      account('c1', 'Child 1', 'p'),
      account('c2', 'Child 2', 'p'),
      account('g', 'Grandchild', 'c1'),
      account('lone', 'Lone'),
    ];

    const aggregated = aggregateTotals(accounts, {
      // The parent has its own direct entries — the Flutter rollup drops these.
      p: { in: 999, out: 999 },
      c1: { in: 100, out: 10 },
      g: { in: 50, out: 5 },
      lone: { in: 7, out: 3 },
    });

    // p = c1 (100/10) + g (50/5) + c2 (0/0)
    expect(aggregated.p).toEqual({ in: 150, out: 15 });
    expect(aggregated.lone).toEqual({ in: 7, out: 3 });
  });

  it('zero-fills accounts with no entries', () => {
    const accounts = [account('a', 'A')];
    expect(aggregateTotals(accounts, {})).toEqual({ a: { in: 0, out: 0 } });
  });
});

describe('rootAccounts / sortAccountsForList', () => {
  const accounts = [
    account('b', 'Beta'),
    account('child', 'Alpha child', 'b'),
    account('a', 'Alpha'),
  ];

  it('returns only roots, name ascending', () => {
    expect(rootAccounts(accounts).map((x) => x.name)).toEqual(['Alpha', 'Beta']);
  });

  it('lists parents before children, then alphabetically', () => {
    // Beta has a child so it sorts with the parents; Alpha has none.
    expect(sortAccountsForList(accounts).map((x) => x.name)).toEqual([
      'Alpha',
      'Beta',
      'Alpha child',
    ]);
  });
});

describe('flattenAccountOptions', () => {
  it('emits parents before children with depth metadata', () => {
    const options = flattenAccountOptions([
      account('p', 'Parent'),
      account('c', 'Child', 'p'),
    ]);
    expect(options).toEqual([
      { id: 'p', label: 'Parent', depth: 0 },
      { id: 'c', label: 'Child', depth: 1 },
    ]);
  });
});
