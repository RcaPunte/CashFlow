import { exportCsv, csvFilename } from '@/export/csv';
import { exportMonthlyReportExcel } from '@/export/excel';
import { exportMonthlyReportPdf } from '@/export/pdf';
import {
  monthlyReportCsvRows,
  monthlyReportSlug,
  type MonthlyReport,
} from './monthlyReport';

/**
 * Single dispatch point for monthly cash book report exports — used by the
 * month-picker dialog, the month statement page and the per-month export menu
 * on the Reports list, so every entry point produces identical files.
 */

export type MonthlyReportFormat = 'pdf' | 'excel' | 'csv';

/** Download `report` (one month or `'all'`) in the chosen format. */
export async function exportMonthlyReport(report: MonthlyReport, format: MonthlyReportFormat, organisation = ''): Promise<void> {
  if (format === 'pdf') {
    await exportMonthlyReportPdf(report, organisation);
  } else if (format === 'excel') {
    exportMonthlyReportExcel(report, organisation);
  } else {
    exportCsv(
      monthlyReportCsvRows(report),
      csvFilename(`cashflow-monthly-report-${report.year}-${monthlyReportSlug(report.scope)}`),
      organisation,
    );
  }
}
