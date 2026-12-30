import { expect, it, vi } from 'vitest';
import * as XLSX from 'xlsx';
import { buildLedgerReport, buildLedgerSummaryReport } from '@/features/ledger/ledgerReport';
import { exportLedgerReport, exportLedgerSummaryReport } from '@/features/ledger/ledgerReportExport';
import { exportLedgerPdf } from './pdf';

const { blobs } = vi.hoisted(() => ({ blobs: [] as Blob[] }));
vi.mock('@/lib/download', () => ({
  fetchAsBase64: async () => null,
  downloadBlob: (blob: Blob) => blobs.push(blob),
  timestampSuffix: () => 'sample',
}));

it('adds the organisation to every report sheet and CSV without changing totals', async () => {
  const params = {
    from: new Date(2025, 0, 1), to: new Date(2025, 11, 31), yearOpening: 350,
    accounts: [{ id: '1', name: 'Cash', account_type: 'cash' as const, user_id: 'u' }],
    openingRows: [],
    entries: [{ id: 'tx', date: '2025-01-15', type: 'debit' as const, account_id: '1', amount: 100 }],
  };
  for (const format of ['excel', 'csv'] as const) {
    await exportLedgerReport(buildLedgerReport(params), format, 'Sample Foundation');
    await exportLedgerSummaryReport(buildLedgerSummaryReport(params), format, 'Sample Foundation');
  }
  expect(blobs).toHaveLength(4);
  for (const blob of blobs) {
    const buf = await new Promise<ArrayBuffer>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = () => reject(reader.error);
      reader.readAsArrayBuffer(blob);
    });
    const wb = XLSX.read(buf);
    for (const tab of wb.SheetNames) expect(wb.Sheets[tab].A1.v).toContain('Sample Foundation');
    const content = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]]);
    expect(content).toContain('Annual opening balance');
    expect(content).toContain('450');
  }
});

it('prints the name once per PDF page, including overflow pages', async () => {
  const { jsPDF } = await import('jspdf');
  const api = jsPDF.API;
  const previous = Object.getOwnPropertyDescriptor(api, 'save');
  let pages = 0;
  let output = '';
  Object.assign(api, {
    save(this: InstanceType<typeof jsPDF>) {
      pages = this.getNumberOfPages();
      output = this.output();
    },
  });
  try {
    await exportLedgerPdf({
      title: 'Ledger', subtitle: 'All accounts', openingBalance: 0,
      entries: Array.from({ length: 95 }, (_, i) => ({
        id: String(i), date: '2025-01-01', type: 'debit', account_id: '1', amount: 10,
      })),
    }, 'Sample Foundation');
    expect(pages).toBeGreaterThan(1);
    expect(output.match(/Sample Foundation/g)).toHaveLength(pages);
  } finally {
    if (previous) Object.defineProperty(api, 'save', previous);
    else Reflect.deleteProperty(api, 'save');
  }
});
