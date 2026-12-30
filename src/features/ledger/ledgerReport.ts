import { ENTRY_TYPE_LABELS } from '@/lib/constants';
import { formatDateDMY, toDateOnly } from '@/lib/date';
import { round2, sum } from '@/lib/utils';
import { selfAndDescendantIds } from '@/features/accounts/accountTree';
import type { Account, EntryType, LedgerEntry } from '@/types';

/**
 * Ledger / A/C report model — the account-wise statement behind the Ledger
 * page's "A/C report…" export (PDF / Excel / CSV).
 *
 * Scope `'all'` writes one statement per **A/C** (root account with its
 * sub-accounts rolled up) that carried a balance into the period or moved money
 * in it; an account id writes that account's statement **including its
 * sub-accounts** (the same roll-up used on the Ledger screen).
 * Opening balances come from every entry dated before `from` (Σ debit −
 * Σ credit), so they match the Ledger page exactly
 * (`ledger/controller/ledger_controller.dart`).
 */

/** `{ account_id, amount, type }` row dated before the report's `from`. */
export interface LedgerOpeningRow {
  account_id: string;
  amount: number;
  type: EntryType;
  accounts?: { name?: string | null } | null;
}

/** `'all'` or an account id (that account + its sub-accounts). */
export type LedgerReportScope = 'all' | string;

export interface LedgerReportRow {
  id: string;
  /** `'YYYY-MM-DD'`. */
  date: string;
  description: string;
  account: string;
  type: EntryType;
  /** `'Receipt'` | `'Expense'`. */
  typeLabel: string;
  amount: number;
  /** `debit` amount, `null` for expenses. */
  receipt: number | null;
  /** `credit` amount, `null` for receipts. */
  expense: number | null;
  /** Running balance after this entry (statement order, oldest first). */
  balance: number;
}

export interface LedgerReportAccount {
  accountId: string;
  account: string;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
  /** Oldest first, with a running balance starting from `openingBalance`. */
  transactions: LedgerReportRow[];
}

export interface LedgerReportTotals {
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface LedgerReport {
  title: string;
  subtitle: string;
  /** `'YYYY-MM-DD'` range bounds. */
  from: string;
  to: string;
  scope: LedgerReportScope;
  yearOpening?: number;
  totals: LedgerReportTotals;
  /** One entry for a single account, one per active account for `'all'`. */
  accounts: LedgerReportAccount[];
}

/** Filename slug: `'all'` or the account name (`'petty-cash'`). */
export function ledgerReportSlug(report: {
  scope: LedgerReportScope;
  accounts: readonly { account: string }[];
}): string {
  if (report.scope === 'all') return 'all';
  const name = report.accounts[0]?.account ?? report.scope;
  return name.toLowerCase().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'account';
}

export function mapLedgerAccounts(
  accounts: readonly Account[],
  allAccounts: readonly Account[] | undefined,
  entries: readonly LedgerEntry[],
  openingRows: readonly LedgerOpeningRow[] = [],
) {
  const names = new Map<string, string>();
  for (const account of accounts) names.set(account.id, account.name);
  for (const row of openingRows) {
    const name = row.accounts?.name;
    if (name && !names.has(row.account_id)) names.set(row.account_id, name);
  }
  for (const entry of entries) {
    const name = entry.accounts?.name;
    if (name && !names.has(entry.account_id)) names.set(entry.account_id, name);
  }
  const resolveName = (accountId: string) => names.get(accountId) ?? accountId;

  // ── Map every account id (any year) onto the selected year's account ──
  const everyAccount = new Map<string, Account>();
  for (const account of allAccounts ?? accounts) everyAccount.set(account.id, account);
  for (const account of accounts) everyAccount.set(account.id, account);

  /** Root → leaf name path — an A/C's identity across years. */
  const pathKey = (accountId: string): string | undefined => {
    const parts: string[] = [];
    const seen = new Set<string>();
    let current = everyAccount.get(accountId);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      parts.unshift(current.name);
      current = current.parent_account_id
        ? everyAccount.get(current.parent_account_id)
        : undefined;
    }
    return parts.length > 0 ? parts.join(' / ') : undefined;
  };

  const currentIds = new Set(accounts.map((account) => account.id));
  const currentIdByPath = new Map<string, string>();
  const currentIdsByName = new Map<string, string[]>();
  for (const account of accounts) {
    const key = pathKey(account.id);
    if (key) currentIdByPath.set(key, account.id);
    const bucket = currentIdsByName.get(account.name);
    if (bucket) bucket.push(account.id);
    else currentIdsByName.set(account.name, [account.id]);
  }

  const idMap = new Map<string, string | null>();
  const mapToCurrentYear = (accountId: string): string | null => {
    if (idMap.has(accountId)) return idMap.get(accountId) ?? null;
    let mapped: string | null = null;
    if (currentIds.has(accountId)) {
      mapped = accountId;
    } else {
      const key = pathKey(accountId);
      if (key) mapped = currentIdByPath.get(key) ?? null;
      if (!mapped) {
        // Restructured/renamed hierarchy: fall back to a unique name match.
        const name = everyAccount.get(accountId)?.name ?? names.get(accountId);
        const candidates = name ? currentIdsByName.get(name) : undefined;
        if (candidates?.length === 1) mapped = candidates[0];
      }
    }
    idMap.set(accountId, mapped);
    return mapped;
  };

  // Opening balance per A/C of this year: Σ debit − Σ credit before `from`.
  // Prior-year ids are mapped onto this year's account; A/Cs that do not exist
  // this year are dropped so only the selected year's A/Cs are reported.
  const opening = new Map<string, number>();
  for (const row of openingRows) {
    const target = mapToCurrentYear(row.account_id);
    if (!target) continue;
    const delta = row.type === 'debit' ? row.amount : -row.amount;
    opening.set(target, (opening.get(target) ?? 0) + delta);
  }

  // Range entries, attributed to this year's account (raw id if unknown).
  const rangeEntries = entries.map((entry) => ({
    entry,
    accountId: mapToCurrentYear(entry.account_id) ?? entry.account_id,
  }));

  return { opening, rangeEntries, resolveName };
}

/**
 * Build the A/C report from the range entries + the pre-range opening rows.
 *
 * `accounts` is the **selected year's** chart of accounts. Because `accounts`
 * rows are year-scoped (the same A/C gets a new id each year), earlier entries
 * — which make up the opening balances — reference previous years' account ids.
 * Pass `allAccounts` (every year) so those ids are matched onto this year's A/C
 * by name path (`Root / Sub`); A/Cs that no longer exist this year are left
 * out, so no previous-year ledger leaks into the report.
 */
export function buildLedgerReport({
  entries,
  openingRows,
  yearOpening,
  accounts,
  allAccounts,
  scope = 'all',
  from,
  to,
}: {
  /** Entries in `[from, to]` (joined with `accounts(name)`). */
  entries: readonly LedgerEntry[];
  /** `{ account_id, amount, type }` rows dated strictly before `from`. */
  openingRows: readonly LedgerOpeningRow[];
  yearOpening?: number;
  /** Accounts of the selected year — the report's rows. */
  accounts: readonly Account[];
  /** Every account of every year — maps prior-year ids onto `accounts`. */
  allAccounts?: readonly Account[];
  scope?: LedgerReportScope;
  from: Date;
  to: Date;
}): LedgerReport {
  const { opening, rangeEntries, resolveName } = mapLedgerAccounts(
    accounts, allAccounts, entries, yearOpening == null ? openingRows : [],
  );

  const buildAccount = (
    accountId: string,
    accountName: string,
    coveredIds: readonly string[],
  ): LedgerReportAccount => {
    const idSet = new Set(coveredIds);
    const openingBalance = round2(
      coveredIds.reduce((total, id) => total + (opening.get(id) ?? 0), 0),
    );

    const ordered = rangeEntries
      .filter((item) => idSet.has(item.accountId))
      .sort(
        (a, b) => a.entry.date.localeCompare(b.entry.date) || a.entry.id.localeCompare(b.entry.id),
      );

    let running = openingBalance;
    let receipts = 0;
    let expenses = 0;

    const transactions: LedgerReportRow[] = ordered.map(({ entry, accountId: currentId }) => {
      const isReceipt = entry.type === 'debit';
      if (isReceipt) receipts += entry.amount;
      else expenses += entry.amount;
      running = round2(running + (isReceipt ? entry.amount : -entry.amount));
      return {
        id: entry.id,
        date: entry.date,
        description: entry.description ?? '',
        account: resolveName(currentId),
        type: entry.type,
        typeLabel: ENTRY_TYPE_LABELS[entry.type],
        amount: entry.amount,
        receipt: isReceipt ? entry.amount : null,
        expense: isReceipt ? null : entry.amount,
        balance: running,
      };
    });

    return {
      accountId,
      account: accountName,
      openingBalance,
      receipts: round2(receipts),
      expenses: round2(expenses),
      closingBalance: round2(openingBalance + receipts - expenses),
      transactions,
    };
  };

  let sections: LedgerReportAccount[];

  if (scope === 'all') {
    // Every account that carried a balance into the period or moved money in it.
    const activeIds = new Set<string>();
    for (const [accountId, value] of opening) {
      if (round2(value) !== 0) activeIds.add(accountId);
    }
    for (const item of rangeEntries) activeIds.add(item.accountId);

    // One row per A/C: a root account absorbs its sub-accounts, so the receipts
    // and expenses of the whole A/C end up on a single row.
    const covered = new Set<string>();
    const roots: LedgerReportAccount[] = [];
    for (const root of accounts) {
      if (root.parent_account_id != null) continue;
      const ids = selfAndDescendantIds(accounts, root.id);
      if (!ids.some((id) => activeIds.has(id))) continue;
      for (const id of ids) covered.add(id);
      roots.push(buildAccount(root.id, root.name, ids));
    }

    // Accounts whose parent is missing from the list still get their own row.
    const orphans = Array.from(activeIds)
      .filter((accountId) => !covered.has(accountId))
      .map((accountId) => buildAccount(accountId, resolveName(accountId), [accountId]));

    sections = [...roots, ...orphans].sort((a, b) => a.account.localeCompare(b.account));
  } else {
    sections = [
      buildAccount(scope, resolveName(scope), selfAndDescendantIds(accounts, scope)),
    ];
  }

  const totals: LedgerReportTotals = {
    openingBalance: round2(sum(sections.map((section) => section.openingBalance))),
    receipts: round2(sum(sections.map((section) => section.receipts))),
    expenses: round2(sum(sections.map((section) => section.expenses))),
    closingBalance: round2(sum(sections.map((section) => section.closingBalance))),
  };

  // The dashboard opening belongs to the full year, never to an individual A/C.
  if (scope === 'all' && yearOpening != null) {
    totals.openingBalance = round2(yearOpening);
    totals.closingBalance = round2(totals.openingBalance + totals.receipts - totals.expenses);
  }
  return {
    yearOpening: scope === 'all' ? yearOpening : undefined,
    title: 'Ledger / A/C report',
    subtitle: `${scope === 'all' ? 'All accounts' : resolveName(scope)} · ${formatDateDMY(from)} – ${formatDateDMY(to)}`,
    from: toDateOnly(from),
    to: toDateOnly(to),
    scope,
    totals,
    accounts: sections,
  };
}

// Include a separate reconciliation line only in overview tables. It is not a
// posting and must never create an account statement or a transaction.
export function overviewRows<T>(report: { accounts: readonly T[]; yearOpening?: number }) {
  if (report.yearOpening == null) return report.accounts;
  return [{
    account: 'Annual opening balance', transactions: 0, openingBalance: report.yearOpening,
    receipts: 0, expenses: 0, closingBalance: report.yearOpening,
  }, ...report.accounts];
}

/**
 * The report as CSV rows — summary block, an accounts overview + Total when the
 * scope is `'all'`, then per account: every transaction with a running balance
 * and a TOTAL row (receipts, expenses, closing balance).
 */
export function ledgerReportCsvRows(report: LedgerReport): (string | number)[][] {
  const rows: (string | number)[][] = [
    [report.title, report.subtitle],
    [],
    ['Opening balance', report.totals.openingBalance],
    ['Receipts', report.totals.receipts],
    ['Expenses', report.totals.expenses],
    ['Closing balance', report.totals.closingBalance],
  ];

  const isAll = report.scope === 'all';
  if (isAll) {
    rows.push(
      [],
      ['Account', 'Opening', 'Receipts', 'Expenses', 'Closing'],
      ...overviewRows(report).map((account) => [
        account.account,
        account.openingBalance,
        account.receipts,
        account.expenses,
        account.closingBalance,
      ]),
      [
        'Total',
        report.totals.openingBalance,
        report.totals.receipts,
        report.totals.expenses,
        report.totals.closingBalance,
      ],
    );
  }

  for (const account of report.accounts) {
    if (isAll) rows.push([], [account.account]);
    rows.push(
      ['Date', 'Description', 'Account', 'Type', 'Receipt', 'Expense', 'Balance'],
      ...account.transactions.map((tx) => [
        tx.date,
        tx.description,
        tx.account,
        tx.typeLabel,
        tx.receipt ?? '',
        tx.expense ?? '',
        tx.balance,
      ]),
      ['TOTAL', '', '', '', account.receipts, account.expenses, account.closingBalance],
    );
  }

  return rows;
}

/**
 * Ledger / A/C **summary** report — one row per account with all of its period
 * totals (transaction count, opening, receipts, expenses, closing) plus a grand
 * Total row. Built on top of the detailed report so every figure matches it.
 */
export interface LedgerSummaryAccount {
  accountId: string;
  account: string;
  /** Number of entries of the account in the period. */
  transactions: number;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface LedgerSummaryTotals {
  transactions: number;
  openingBalance: number;
  receipts: number;
  expenses: number;
  closingBalance: number;
}

export interface LedgerSummaryReport {
  title: string;
  subtitle: string;
  from: string;
  to: string;
  scope: LedgerReportScope;
  yearOpening?: number;
  totals: LedgerSummaryTotals;
  /** One row per account (or the single account with its sub-accounts rolled up). */
  accounts: LedgerSummaryAccount[];
}

/** Build the summary report from the same inputs as `buildLedgerReport`. */
export function buildLedgerSummaryReport({
  entries,
  openingRows,
  yearOpening,
  accounts,
  allAccounts,
  scope = 'all',
  from,
  to,
}: {
  entries: readonly LedgerEntry[];
  openingRows: readonly LedgerOpeningRow[];
  yearOpening?: number;
  accounts: readonly Account[];
  /** Every account of every year — maps prior-year ids onto `accounts`. */
  allAccounts?: readonly Account[];
  scope?: LedgerReportScope;
  from: Date;
  to: Date;
}): LedgerSummaryReport {
  const detailed = buildLedgerReport({
    entries,
    openingRows,
    yearOpening,
    accounts,
    allAccounts,
    scope,
    from,
    to,
  });

  const rows: LedgerSummaryAccount[] = detailed.accounts.map((section) => ({
    accountId: section.accountId,
    account: section.account,
    transactions: section.transactions.length,
    openingBalance: section.openingBalance,
    receipts: section.receipts,
    expenses: section.expenses,
    closingBalance: section.closingBalance,
  }));

  return {
    yearOpening: detailed.yearOpening,
    title: 'Ledger / A/C summary report',
    subtitle: detailed.subtitle,
    from: detailed.from,
    to: detailed.to,
    scope: detailed.scope,
    totals: {
      transactions: rows.reduce((total, row) => total + row.transactions, 0),
      ...detailed.totals,
    },
    accounts: rows,
  };
}

/**
 * The summary report as CSV rows — title/subtitle, the one-row-per-account
 * table and a Total row.
 */
export function ledgerSummaryCsvRows(report: LedgerSummaryReport): (string | number)[][] {
  return [
    [report.title, report.subtitle],
    [],
    ['Account', 'Transactions', 'Opening', 'Receipts', 'Expenses', 'Closing'],
    ...overviewRows(report).map((row) => [
      row.account,
      row.transactions,
      row.openingBalance,
      row.receipts,
      row.expenses,
      row.closingBalance,
    ]),
    [
      'Total',
      report.totals.transactions,
      report.totals.openingBalance,
      report.totals.receipts,
      report.totals.expenses,
      report.totals.closingBalance,
    ],
  ];
}
