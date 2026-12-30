import * as XLSX from 'xlsx';
import { IMPORT_EXTENSIONS } from '@/lib/constants';
import type { SpreadsheetCell, SpreadsheetTable } from './types';

/** Thrown by the reader with a user-facing message. */
export class SpreadsheetReadException extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SpreadsheetReadException';
  }
}

/** `SpreadsheetFileReader.supportedExtensions`. */
const SUPPORTED = new Set<string>(IMPORT_EXTENSIONS.filter((extension) => extension !== 'numbers'));

export function fileExtension(fileName: string): string {
  const parts = fileName.split('.');
  return parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
}

export function isSupportedFile(fileName: string): boolean {
  return SUPPORTED.has(fileExtension(fileName));
}

function cellFromWorksheet(worksheet: XLSX.WorkSheet, address: string): SpreadsheetCell {
  const cell = worksheet[address] as XLSX.CellObject | undefined;
  if (!cell) return null;

  // A formula whose cached result was never saved (mirrors `SpreadsheetFormulaWithoutValue`).
  if (cell.f && (cell.v === undefined || cell.v === null)) {
    return { formula: cell.f };
  }
  if (cell.t === 'd' && cell.v instanceof Date) return cell.v;
  if (cell.v === undefined || cell.v === null) return null;
  if (cell.t === 'n') return Number(cell.v);
  if (cell.t === 'b') return Boolean(cell.v);
  return String(cell.w ?? cell.v);
}

function worksheetToRows(worksheet: XLSX.WorkSheet): SpreadsheetCell[][] {
  const ref = worksheet['!ref'];
  if (!ref) return [];
  const range = XLSX.utils.decode_range(ref);
  const rows: SpreadsheetCell[][] = [];

  for (let rowIndex = range.s.r; rowIndex <= range.e.r; rowIndex += 1) {
    const row: SpreadsheetCell[] = [];
    for (let columnIndex = range.s.c; columnIndex <= range.e.c; columnIndex += 1) {
      row.push(cellFromWorksheet(worksheet, XLSX.utils.encode_cell({ r: rowIndex, c: columnIndex })));
    }
    rows.push(row);
  }
  return rows;
}

function isBlankRow(row: readonly SpreadsheetCell[]): boolean {
  return row.every((cell) => cell === null || `${cell}`.trim().length === 0);
}

/**
 * Port of `cash_book/import/spreadsheet_file_reader.dart`.
 *
 * SheetJS handles CSV/TSV/XLSX/XLS/ODS in one path, so the Dart reader's three
 * branches collapse into a single `XLSX.read`. Apple Numbers files are rejected
 * with the same message the Flutter app shows.
 */
export async function readSpreadsheet(fileName: string, data: ArrayBuffer): Promise<SpreadsheetTable[]> {
  const extension = fileExtension(fileName);

  if (extension === 'numbers') {
    throw new SpreadsheetReadException(
      'Apple Numbers files are not supported directly. Export the file as XLSX or CSV first.',
    );
  }
  if (!SUPPORTED.has(extension)) {
    throw new SpreadsheetReadException('Choose a CSV, TSV, XLSX, XLS, or ODS spreadsheet.');
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(data, { type: 'array', cellDates: true, cellFormula: true });
  } catch (error) {
    const message = String(error).toLowerCase();
    if (message.includes('password') || message.includes('encrypt') || message.includes('protected')) {
      throw new SpreadsheetReadException(
        'This spreadsheet is password-protected or encrypted and cannot be imported.',
      );
    }
    throw new SpreadsheetReadException(`The spreadsheet could not be read: ${String(error)}`);
  }

  const tables: SpreadsheetTable[] = workbook.SheetNames.map((name) => ({
    name,
    rows: worksheetToRows(workbook.Sheets[name]),
  })).filter((table) => !table.rows.every(isBlankRow));

  if (tables.length === 0) {
    throw new SpreadsheetReadException('No spreadsheet rows were found.');
  }
  return tables;
}
