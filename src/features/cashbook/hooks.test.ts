import { describe, expect, it } from 'vitest';
import { applyCashbookFilter } from './hooks';
import type { CashbookFilter, Entry } from '@/types';

const baseFilter: CashbookFilter = {
  sort: 'date_desc',
  type: 'all',
  search: '',
  fromDate: null,
  toDate: null,
};

function entry(partial: Partial<Entry> & Pick<Entry, 'date' | 'amount' | 'type'>): Entry {
  return {
    id: partial.id ?? `${partial.date}-${partial.amount}`,
    account_id: 'a',
    description: partial.description ?? null,
    ...partial,
  } as Entry;
}

const entries: Entry[] = [
  entry({ date: '2025-01-05', amount: 300, type: 'debit', description: 'Salary' }),
  entry({ date: '2025-01-20', amount: 100, type: 'credit', description: 'Stationery' }),
  entry({ date: '2025-02-01', amount: 200, type: 'debit', description: 'Consulting' }),
];

/** Port of the client-side filter/sort block in `cash_book_controller.dart`. */
describe('applyCashbookFilter', () => {
  it('defaults to date descending', () => {
    expect(applyCashbookFilter(entries, baseFilter).map((e) => e.date)).toEqual([
      '2025-02-01',
      '2025-01-20',
      '2025-01-05',
    ]);
  });

  it('filters by type', () => {
    const result = applyCashbookFilter(entries, { ...baseFilter, type: 'credit' });
    expect(result.map((e) => e.description)).toEqual(['Stationery']);
  });

  it('filters by an inclusive date range', () => {
    const result = applyCashbookFilter(entries, {
      ...baseFilter,
      fromDate: new Date(2025, 0, 5),
      toDate: new Date(2025, 0, 31),
    });
    expect(result.map((e) => e.date)).toEqual(['2025-01-20', '2025-01-05']);
  });

  it('searches descriptions and amounts', () => {
    expect(
      applyCashbookFilter(entries, { ...baseFilter, search: 'station' }).map((e) => e.date),
    ).toEqual(['2025-01-20']);
    expect(applyCashbookFilter(entries, { ...baseFilter, search: '200' }).map((e) => e.date)).toEqual(
      ['2025-02-01'],
    );
  });

  it('sorts by amount ascending and by description', () => {
    expect(
      applyCashbookFilter(entries, { ...baseFilter, sort: 'amount_asc' }).map((e) => e.amount),
    ).toEqual([100, 200, 300]);
    expect(
      applyCashbookFilter(entries, { ...baseFilter, sort: 'desc_asc' }).map((e) => e.description),
    ).toEqual(['Consulting', 'Salary', 'Stationery']);
  });
});
