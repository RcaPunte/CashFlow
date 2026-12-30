import { exportCsv, csvFilename } from '@/export/csv';
import { exportLedgerReportExcel, exportLedgerSummaryExcel } from '@/export/excel';
import { exportLedgerReportPdf, exportLedgerSummaryPdf } from '@/export/pdf';
import {
  ledgerReportCsvRows,
  ledgerReportSlug,
  ledgerSummaryCsvRows,
  type LedgerReport,
  type LedgerSummaryReport,
} from './ledgerReport';

/**
 * Single dispatch point for Ledger / A/C report exports — both report kinds in
 * PDF / Excel / CSV: the detailed statements (`exportLedgerReport`) and the
 * one-row-per-account summary (`exportLedgerSummaryReport`).
 */

export type LedgerReportFormat = 'pdf' | 'excel' | 'csv';

/** Download the detailed A/C report (statements with transactions) in `format`. */
export async function exportLedgerReport(report: LedgerReport, format: LedgerReportFormat, organisation = ''): Promise<void> {
  if (format === 'pdf') {
    await exportLedgerReportPdf(report, organisation);
  } else if (format === 'excel') {
    exportLedgerReportExcel(report, organisation);
  } else {
    exportCsv(
      ledgerReportCsvRows(report),
      csvFilename(`cashflow-ledger-report-${ledgerReportSlug(report)}`),
      organisation,
    );
  }
}

/** Download the A/C summary report (one row per account) in `format`. */
export async function exportLedgerSummaryReport(
  report: LedgerSummaryReport,
  format: LedgerReportFormat,
  organisation = '',
): Promise<void> {
  if (format === 'pdf') {
    await exportLedgerSummaryPdf(report, organisation);
  } else if (format === 'excel') {
    exportLedgerSummaryExcel(report, organisation);
  } else {
    exportCsv(
      ledgerSummaryCsvRows(report),
      csvFilename(`cashflow-ledger-summary-${ledgerReportSlug(report)}`),
      organisation,
    );
  }
}
