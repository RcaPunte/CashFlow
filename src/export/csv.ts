import * as XLSX from 'xlsx';
import { downloadBlob, timestampSuffix } from '@/lib/download';

/**
 * CSV export — the Flutter app used the `csv` package. We build the CSV through
 * SheetJS (`sheet_to_csv`), which handles quoting/escaping correctly and avoids
 * another dependency.
 */
export function exportCsv(rows: (string | number | null | undefined)[][], filename: string, organisation = ''): void {
  const name = organisation.trim();
  // Keep the name in a labelled text field even when it begins with a formula character.
  const worksheet = XLSX.utils.aoa_to_sheet(name ? [[`Organisation: ${name}`], ...rows] : rows);
  const csv = XLSX.utils.sheet_to_csv(worksheet);
  downloadBlob(new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' }), filename);
}

export function csvFilename(prefix: string): string {
  return `${prefix}-${timestampSuffix()}.csv`;
}
