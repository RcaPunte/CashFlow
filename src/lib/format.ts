import { MONTH_LABELS_LONG } from './date';

/**
 * Currency is **INR (₹)** throughout the app (project_docs.md §6), formatted with
 * the `en-IN` locale to match `NumberFormat.currency(locale: 'en_IN')`.
 */
const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat('en-IN', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** `₹12,345.60` */
export function formatCurrency(value: number | null | undefined): string {
  return inrFormatter.format(Number(value ?? 0));
}

/** `₹12.3K` — for chart axes and dense KPI tiles. */
export function formatCompactCurrency(value: number | null | undefined): string {
  return `₹${inrCompactFormatter.format(Number(value ?? 0))}`;
}

/** Plain grouped number, no currency symbol. */
const numberFormatter = new Intl.NumberFormat('en-IN', {
  maximumFractionDigits: 2,
});

export function formatNumber(value: number | null | undefined): string {
  return numberFormatter.format(Number(value ?? 0));
}

/** `12.5%` (already a percentage, not a fraction). */
export function formatPercent(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '—';
  return `${value.toFixed(1)}%`;
}

/** `'2024-03'` or `(2024, 3)` → `'March 2024'`. */
export function formatMonthYear(year: number, month: number): string {
  const label = MONTH_LABELS_LONG[Math.min(Math.max(month, 1), 12) - 1];
  return `${label} ${year}`;
}

/** `'2024-03'` → `'March 2024'`. */
export function formatMonthKey(key: string): string {
  const [yearStr, monthStr] = key.split('-');
  const year = Number(yearStr);
  const month = Number(monthStr);
  if (!year || !month) return key;
  return formatMonthYear(year, month);
}

/** Trim and title-case status/type tokens (`'draft'` → `'Draft'`). */
export function titleCase(value: string | null | undefined): string {
  if (!value) return '';
  return value.charAt(0).toUpperCase() + value.slice(1);
}
