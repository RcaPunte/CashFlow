import * as React from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Download, FileSpreadsheet, Upload } from 'lucide-react';
import { PageHeader } from '@/components/PageHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { useSelectedYear } from '@/hooks/useSelectedYear';
import { fetchAllAccounts } from '@/features/accounts/api';
import { invalidateEntryData } from '@/lib/queryKeys';
import { MAX_IMPORT_BYTES } from '@/lib/constants';
import { dateInputValue, parseDateOnly } from '@/lib/date';
import { exportCashbookTemplate } from '@/export/excel';
import { toast, toastError } from '@/stores/toastStore';
import { detectMapping, parseImportTable, validateImportDrafts } from './parse';
import { importDrafts, fetchExistingSignatures } from './importEntries';
import { SpreadsheetReadException, readSpreadsheet } from './readSpreadsheet';
import {
  draftAccountDisplayName,
  draftAmount,
  draftHasErrors,
  draftHasWarnings,
  draftType,
  type ImportColumnMapping,
  type ImportEntryDraft,
  type SpreadsheetTable,
} from './types';

type Stage = 'chooseFile' | 'selectSheets' | 'review';

interface ParsedSheet {
  table: SpreadsheetTable;
  mapping: ImportColumnMapping;
}

/**
 * Port of `cash_book/import/spreadsheet_import_screen.dart`.
 *
 * The Flutter screen is a 3-stage in-place flow (`_ImportStage`):
 *   chooseFile → selectSheets → review → "Import N rows".
 * The React version keeps the identical stages as one route (`/import`), which
 * the shell links to from the cash book and the entry form (project_docs.md §2.5).
 */
export default function SpreadsheetImportPage() {
  const navigate = useNavigate();
  const year = useSelectedYear();
  const client = useQueryClient();
  const inputRef = React.useRef<HTMLInputElement>(null);

  const [stage, setStage] = React.useState<Stage>('chooseFile');
  const [fileName, setFileName] = React.useState('');
  const [tables, setTables] = React.useState<SpreadsheetTable[]>([]);
  const [selectedSheets, setSelectedSheets] = React.useState<Set<string>>(new Set());
  const [drafts, setDrafts] = React.useState<ImportEntryDraft[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const accountsQuery = useQuery({
    queryKey: ['accounts', 'all'],
    queryFn: fetchAllAccounts,
  });

  const importMutation = useMutation({
    mutationFn: (rows: ImportEntryDraft[]) => importDrafts(rows),
    onSuccess: (result) => {
      invalidateEntryData(client, year);
      if (result.failedRows.length > 0) {
        toast({
          title: `Imported ${result.imported} of ${result.imported + result.failedRows.length} rows`,
          description: `${result.failedRows.length} row(s) failed.`,
          variant: 'default',
        });
      } else {
        toast({ title: `Imported ${result.imported} rows`, variant: 'success' });
      }
      navigate('/cashbook');
    },
    onError: (err) => toastError('Import failed', (err as Error).message),
  });

  async function handleFile(file: File) {
    setError(null);
    if (file.size > MAX_IMPORT_BYTES) {
      setError('The file is larger than 25 MB.');
      return;
    }

    setBusy(true);
    try {
      const data = await file.arrayBuffer();
      const parsed = await readSpreadsheet(file.name, data);
      setFileName(file.name);
      setTables(parsed);
      setSelectedSheets(new Set(parsed.map((table) => table.name)));

      if (parsed.length === 1) {
        await runParse(parsed);
      } else {
        setStage('selectSheets');
      }
    } catch (err) {
      setError(
        err instanceof SpreadsheetReadException || err instanceof Error
          ? err.message
          : 'The spreadsheet could not be read.',
      );
    } finally {
      setBusy(false);
    }
  }

  /** Detect the column mapping for each chosen sheet, parse and validate the drafts. */
  async function runParse(chosen: SpreadsheetTable[]) {
    setError(null);

    const parsedSheets: ParsedSheet[] = [];
    for (const table of chosen) {
      const mapping = detectMapping(table);
      if (!mapping) {
        setError(
          `Could not find the required columns (date, account and a receipt/expense or type+amount pair) in "${table.name}".`,
        );
        return;
      }
      parsedSheets.push({ table, mapping });
    }

    const nextDrafts = parsedSheets.flatMap(({ table, mapping }) => parseImportTable(table, mapping));
    if (nextDrafts.length === 0) {
      setError('No data rows were found below the header row.');
      return;
    }

    // Duplicate detection against the user's existing entries.
    const dates = nextDrafts
      .map((draft) => draft.date)
      .filter((date): date is Date => date !== null);
    let existing = new Set<string>();
    if (dates.length > 0) {
      const min = new Date(Math.min(...dates.map((d) => d.getTime())));
      const max = new Date(Math.max(...dates.map((d) => d.getTime() + 86_400_000)));
      try {
        existing = await fetchExistingSignatures(min, max);
      } catch {
        // Non-fatal: proceed without de-duplication if the lookup fails.
      }
    }

    validateImportDrafts(nextDrafts, accountsQuery.data ?? [], existing);
    setDrafts(nextDrafts);
    setStage('review');
  }

  function toggleDraft(index: number, selected: boolean) {
    setDrafts((prev) => prev.map((draft, i) => (i === index ? { ...draft, selected } : draft)));
  }

  function updateDraft(index: number, patch: Partial<ImportEntryDraft>) {
    setDrafts((prev) => prev.map((draft, i) => (i === index ? { ...draft, ...patch } : draft)));
  }

  function selectAll(selected: boolean) {
    setDrafts((prev) => prev.map((draft) => ({ ...draft, selected: selected && !draftHasErrors(draft) })));
  }

  function reset() {
    setStage('chooseFile');
    setFileName('');
    setTables([]);
    setSelectedSheets(new Set());
    setDrafts([]);
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  }

  const selectedDrafts = drafts.filter((draft) => draft.selected && !draftHasErrors(draft));
  const errorCount = drafts.filter(draftHasErrors).length;
  const warningCount = drafts.filter((draft) => !draftHasErrors(draft) && draftHasWarnings(draft)).length;


  return (
    <div className="space-y-6">
      <PageHeader
        title="Import spreadsheet"
        description="CSV, TSV, XLSX, XLS or ODS up to 25 MB."
        actions={
          <>
            <Button variant="outline" onClick={() => navigate(-1)}>
              <ArrowLeft />
              Back
            </Button>
            <Button variant="outline" onClick={exportCashbookTemplate}>
              <Download />
              Template
            </Button>
            {stage === 'review' ? (
              <Button variant="outline" onClick={reset}>
                Start over
              </Button>
            ) : null}
          </>
        }
      />

      {error ? (
        <p
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm font-medium text-destructive"
        >
          {error}
        </p>
      ) : null}

      {stage === 'chooseFile' ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <span className="flex h-12 w-12 items-center justify-center rounded-full bg-secondary">
              <Upload className="h-5 w-5" />
            </span>
            <div>
              <p className="font-medium">Choose a spreadsheet to import</p>
              <p className="text-sm text-muted-foreground">
                The header row can be any of the first 20 rows and must include a date, an account
                and either receipt/expense columns or a type + amount pair.
              </p>
            </div>
            <input
              ref={inputRef}
              type="file"
              accept=".csv,.tsv,.xlsx,.xls,.ods,.numbers"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void handleFile(file);
              }}
            />
            <Button loading={busy} onClick={() => inputRef.current?.click()}>
              <FileSpreadsheet />
              Select file
            </Button>
          </CardContent>
        </Card>
      ) : null}

      {stage === 'selectSheets' ? (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Select sheets</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p className="text-sm text-muted-foreground">
              “{fileName}” contains {tables.length} sheets. Choose the ones to import.
            </p>
            <ul className="space-y-2">
              {tables.map((table) => (
                <li key={table.name} className="flex items-center gap-3 rounded-md border p-3">
                  <Checkbox
                    id={`sheet-${table.name}`}
                    checked={selectedSheets.has(table.name)}
                    onCheckedChange={(checked) =>
                      setSelectedSheets((prev) => {
                        const next = new Set(prev);
                        if (checked) next.add(table.name);
                        else next.delete(table.name);
                        return next;
                      })
                    }
                  />
                  <label htmlFor={`sheet-${table.name}`} className="flex-1 text-sm font-medium">
                    {table.name}
                    <span className="ml-2 text-xs text-muted-foreground">
                      {table.rows.length} rows
                    </span>
                  </label>
                </li>
              ))}
            </ul>
            <div className="flex justify-end">
              <Button
                loading={busy}
                disabled={selectedSheets.size === 0}
                onClick={() => {
                  setBusy(true);
                  void runParse(tables.filter((table) => selectedSheets.has(table.name))).finally(
                    () => setBusy(false),
                  );
                }}
              >
                Continue
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      {stage === 'review' ? (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
            <CardTitle className="text-base">Review {drafts.length} rows</CardTitle>
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="success">{selectedDrafts.length} selected</Badge>
              {errorCount > 0 ? <Badge variant="destructive">{errorCount} errors</Badge> : null}
              {warningCount > 0 ? <Badge variant="warning">{warningCount} warnings</Badge> : null}
              <Button variant="ghost" size="sm" onClick={() => selectAll(true)}>
                Select all
              </Button>
              <Button variant="ghost" size="sm" onClick={() => selectAll(false)}>
                Select none
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-[48px]" />
                  <TableHead className="w-[72px]">Row</TableHead>
                  <TableHead className="w-[150px]">Date</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="w-[130px] text-right">Amount</TableHead>
                  <TableHead className="w-[110px]">Type</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {drafts.map((draft, index) => {
                  const type = draftType(draft);
                  const hasErrors = draftHasErrors(draft);
                  return (
                    <React.Fragment key={`${draft.sourceSheet}-${draft.sourceRow}`}>
                      <TableRow className={hasErrors ? 'bg-destructive/5' : undefined}>
                        <TableCell>
                          <Checkbox
                            aria-label={`Include row ${draft.sourceRow}`}
                            checked={draft.selected}
                            disabled={hasErrors}
                            onCheckedChange={(checked) => toggleDraft(index, Boolean(checked))}
                          />
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {draft.sourceRow}
                        </TableCell>
                        <TableCell>
                          <Input
                            type="date"
                            className="h-8"
                            value={dateInputValue(draft.date)}
                            onChange={(e) =>
                              updateDraft(index, {
                                // Parse as a local date — `new Date('YYYY-MM-DD')` is UTC.
                                date: e.target.value ? parseDateOnly(e.target.value) : null,
                              })
                            }
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            className="h-8"
                            value={draft.accountName}
                            placeholder={draftAccountDisplayName(draft) ?? 'Account'}
                            onChange={(e) => updateDraft(index, { accountName: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            className="h-8"
                            value={draft.description}
                            onChange={(e) => updateDraft(index, { description: e.target.value })}
                          />
                        </TableCell>
                        <TableCell>
                          <Input
                            type="number"
                            step="0.01"
                            className="num h-8 text-right"
                            value={draftAmount(draft) ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed = raw.trim() === '' ? null : Number(raw);
                              const effective = type ?? 'debit';
                              updateDraft(
                                index,
                                effective === 'debit'
                                  ? { receipt: parsed, expense: null }
                                  : { expense: parsed, receipt: null },
                              );
                            }}
                          />
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              type === 'debit'
                                ? 'success'
                                : type === 'credit'
                                  ? 'destructive'
                                  : 'muted'
                            }
                          >
                            {type === 'debit' ? 'Receipt' : type === 'credit' ? 'Expense' : '—'}
                          </Badge>
                        </TableCell>
                      </TableRow>
                      {draft.issues.length > 0 ? (
                        <TableRow className={hasErrors ? 'bg-destructive/5' : undefined}>
                          <TableCell />
                          <TableCell colSpan={6} className="pt-0">
                            <ul className="space-y-0.5">
                              {draft.issues.map((issue, issueIndex) => (
                                <li
                                  key={issueIndex}
                                  className={
                                    issue.severity === 'error'
                                      ? 'text-xs font-medium text-destructive'
                                      : 'text-xs text-warning'
                                  }
                                >
                                  {issue.severity === 'error' ? '✕' : '⚠'} {issue.message}
                                </li>
                              ))}
                            </ul>
                          </TableCell>
                        </TableRow>
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
          <CardContent className="flex flex-col gap-3 border-t sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground">
              Rows with errors are excluded automatically.
            </p>
            <Button
              loading={importMutation.isPending}
              disabled={selectedDrafts.length === 0}
              onClick={() => void importMutation.mutateAsync(drafts)}
            >
              Import {selectedDrafts.length} rows
            </Button>
          </CardContent>
        </Card>
      ) : null}

    </div>
  );
}
