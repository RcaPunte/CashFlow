/**
 * Date helpers.
 *
 * `entries.date` is a Postgres `date` column (project_docs.md §3.3.1 #3), so all
 * write payloads and range bounds are funnelled through `toDateOnly()` to avoid
 * `timestamptz`-shaped bugs (project_docs.md §3.5.6 #4).
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** `'YYYY-MM-DD'` in local time — the shape Postgres expects for a `date` column. */
export function toDateOnly(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** First instant of a 1-based month. */
export function monthStart(year: number, month: number): Date {
  return new Date(year, month - 1, 1);
}

/** Last instant of a 1-based month (23:59:59). Mirrors `DateTime(y, m, 0)`. */
export function monthEnd(year: number, month: number): Date {
  return new Date(year, month, 0, 23, 59, 59);
}

/**
 * Parse a `'YYYY-MM-DD'` (or full ISO) string into a local `Date` at midnight,
 * avoiding the UTC shift that `new Date('2024-01-01')` causes.
 */
export function parseDateOnly(value: string): Date {
  const [datePart] = value.split('T');
  const [y, m, d] = datePart.split('-').map(Number);
  if (!y || !m || !d) return new Date(value);
  return new Date(y, m - 1, d);
}

/** `'YYYY-MM'` bucket key. Mirrors `"${d.year}-${d.month.padLeft(2,'0')}"`. */
export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

export const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export const MONTH_LABELS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

/** 1-based month index (`1` → `'Jan'`). */
export function monthLabel(month: number): string {
  return MONTH_LABELS[Math.min(Math.max(month, 1), 12) - 1];
}

/** `dd/MM/yyyy` — the format the Flutter code used via `DateFormat('dd/MM/yyyy')`. */
export function formatDateDMY(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? parseDateOnly(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
}

/** `'YYYY-MM-DD'` → `Date` (alias kept for readability at call sites). */
export const toDate = parseDateOnly;

/** `value` as `'YYYY-MM-DD'` for `<input type="date">`. */
export function dateInputValue(value: string | Date | null | undefined): string {
  if (!value) return '';
  const d = typeof value === 'string' ? parseDateOnly(value) : value;
  if (Number.isNaN(d.getTime())) return '';
  return toDateOnly(d);
}
