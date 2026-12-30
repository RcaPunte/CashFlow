import { useQuery } from '@tanstack/react-query';
import { toDateOnly } from '@/lib/date';
import { fetchLedgerPeriod } from './api';

export function calendarPeriod(year: number) {
  return { from: new Date(year, 0, 1), to: new Date(year, 11, 31) };
}

export function useLedgerPeriod(from: Date, to: Date, enabled = true) {
  const start = toDateOnly(from);
  const end = toDateOnly(to);
  return useQuery({
    queryKey: ['ledger', 'period', start, end],
    queryFn: () => fetchLedgerPeriod(start, end),
    enabled,
  });
}
