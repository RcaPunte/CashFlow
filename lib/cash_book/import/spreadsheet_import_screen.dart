import 'package:cashledger/account/model/account_model.dart';
import 'package:cashledger/cash_book/controller/cash_book_controller.dart';
import 'package:cashledger/cash_book/controller/cash_book_group_provider.dart';
import 'package:cashledger/cash_book/import/cashbook_template_exporter.dart';
import 'package:cashledger/cash_book/import/spreadsheet_file_reader.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_models.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_parser.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_repository.dart';
import 'package:cashledger/cash_book/ui/widget/financial_yeaer_selector.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

enum _ImportStage { chooseFile, selectSheets, review }

enum _ReviewFilter { all, needsReview, ready }

class SpreadsheetImportScreen extends ConsumerStatefulWidget {
  const SpreadsheetImportScreen({super.key});

  @override
  ConsumerState<SpreadsheetImportScreen> createState() =>
      _SpreadsheetImportScreenState();
}

class _SpreadsheetImportScreenState
    extends ConsumerState<SpreadsheetImportScreen> {
  final _reader = SpreadsheetFileReader();
  final _dateFormat = DateFormat('dd MMM yyyy');
  final _amountFormat = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 2,
  );

  _ImportStage _stage = _ImportStage.chooseFile;
  _ReviewFilter _filter = _ReviewFilter.all;
  String? _fileName;
  List<SpreadsheetTable> _tables = const [];
  final Set<String> _selectedSheets = {};
  List<AccountModel> _accounts = const [];
  List<ImportEntryDraft> _drafts = [];
  Set<String> _existingSignatures = const {};
  bool _busy = false;

  Future<void> _pickFile() async {
    try {
      final result = await FilePicker.pickFiles(
        dialogTitle: 'Choose spreadsheet',
        type: FileType.custom,
        allowedExtensions: const [
          'csv',
          'tsv',
          'xlsx',
          'xls',
          'ods',
          'numbers',
        ],
        withData: true,
      );
      if (result == null || !mounted) return;
      final file = result.files.single;
      if (file.size > 25 * 1024 * 1024) {
        await _showMessage(
          'File too large',
          'Choose a spreadsheet smaller than 25 MB.',
        );
        return;
      }
      final Uint8List? bytes = file.bytes;
      if (bytes == null) {
        await _showMessage(
          'Unable to read file',
          'The selected file returned no data.',
        );
        return;
      }

      setState(() => _busy = true);
      final tables = await _reader.read(file.name, bytes);
      if (!mounted) return;
      setState(() {
        _fileName = file.name;
        _tables = tables;
        _selectedSheets
          ..clear()
          ..addAll(tables.map((table) => table.name));
        _stage = tables.length == 1
            ? _ImportStage.chooseFile
            : _ImportStage.selectSheets;
      });
      if (tables.length == 1) await _prepareReview();
    } on SpreadsheetReadException catch (error) {
      if (mounted) await _showMessage('Import unavailable', error.message);
    } catch (error) {
      if (mounted) await _showMessage('Import unavailable', '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _exportTemplate() async {
    setState(() => _busy = true);
    try {
      final year = ref.read(yearProvider);
      List<AccountModel> accounts;
      try {
        accounts = await ref
            .read(spreadsheetImportRepositoryProvider)
            .fetchAccounts();
      } catch (_) {
        accounts = const [];
      }
      await CashbookTemplateExporter.export(year: year, accounts: accounts);
    } catch (error) {
      if (mounted) await _showMessage('Template export failed', '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _prepareReview() async {
    if (_selectedSheets.isEmpty) {
      await _showMessage(
        'Select a sheet',
        'Select at least one sheet to continue.',
      );
      return;
    }
    setState(() => _busy = true);
    try {
      final selected = _tables
          .where((table) => _selectedSheets.contains(table.name))
          .toList();
      final mappings = <String, ImportColumnMapping>{};
      for (final table in selected) {
        var mapping = SpreadsheetImportParser.detectMapping(table);
        if (mapping == null) {
          if (!mounted) return;
          mapping = await Navigator.of(context).push<ImportColumnMapping>(
            CupertinoPageRoute(
              builder: (_) => SpreadsheetColumnMappingScreen(table: table),
            ),
          );
          if (mapping == null) return;
        }
        mappings[table.name] = mapping;
      }

      final repository = ref.read(spreadsheetImportRepositoryProvider);
      final accounts = await repository.fetchAccounts();
      final drafts = <ImportEntryDraft>[];
      for (final table in selected) {
        drafts.addAll(
          SpreadsheetImportParser.parseTable(table, mappings[table.name]!),
        );
      }
      if (drafts.isEmpty) {
        throw const SpreadsheetReadException(
          'No data rows were found below the headers.',
        );
      }

      SpreadsheetImportParser.validateAll(drafts, accounts);
      final dates =
          drafts.map((draft) => draft.date).whereType<DateTime>().toList()
            ..sort();
      var existing = <String>{};
      if (dates.isNotEmpty) {
        existing = await repository.fetchExistingSignatures(
          dates.first,
          dates.last,
        );
        SpreadsheetImportParser.validateAll(
          drafts,
          accounts,
          existingSignatures: existing,
        );
      }
      if (!mounted) return;
      setState(() {
        _accounts = accounts;
        _drafts = drafts;
        _existingSignatures = existing;
        _stage = _ImportStage.review;
        _filter = _ReviewFilter.all;
      });
    } on SpreadsheetReadException catch (error) {
      if (mounted) await _showMessage('Nothing to import', error.message);
    } catch (error) {
      if (mounted) await _showMessage('Could not prepare import', '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _editDraft(ImportEntryDraft draft) async {
    final edit = await showCupertinoModalPopup<_DraftEdit>(
      context: context,
      builder: (_) => SpreadsheetRowEditor(draft: draft, accounts: _accounts),
    );
    if (edit == null || !mounted) return;
    setState(() {
      draft
        ..date = edit.date
        ..description = edit.description
        ..accountId = edit.account.id
        ..accountName = edit.account.name
        ..receipt = edit.type == 'debit' ? edit.amount : null
        ..expense = edit.type == 'credit' ? edit.amount : null
        ..selected = true
        ..hasFormulaWithoutValue = false
        ..duplicateDefaultApplied = false;
      SpreadsheetImportParser.validateAll(
        _drafts,
        _accounts,
        existingSignatures: _existingSignatures,
      );
    });
  }

  Future<void> _importReadyRows() async {
    final selected = _drafts
        .where((draft) => draft.selected && !draft.hasErrors)
        .toList();
    if (selected.isEmpty) {
      await _showMessage(
        'No rows selected',
        'Select at least one valid row to import.',
      );
      return;
    }
    final warningCount = selected.where((draft) => draft.hasWarnings).length;
    if (warningCount > 0) {
      final proceed = await showCupertinoDialog<bool>(
        context: context,
        builder: (dialogContext) => CupertinoAlertDialog(
          title: const Text('Import rows with warnings?'),
          content: Text(
            '$warningCount selected ${warningCount == 1 ? 'row has' : 'rows have'} warnings.',
          ),
          actions: [
            CupertinoDialogAction(
              onPressed: () => Navigator.pop(dialogContext, false),
              child: const Text('Review'),
            ),
            CupertinoDialogAction(
              isDefaultAction: true,
              onPressed: () => Navigator.pop(dialogContext, true),
              child: const Text('Import'),
            ),
          ],
        ),
      );
      if (proceed != true) return;
    }

    setState(() => _busy = true);
    try {
      final result = await ref
          .read(spreadsheetImportRepositoryProvider)
          .insertDrafts(selected);
      if (!mounted) return;
      ref.invalidate(entriesListProvider);
      ref.invalidate(groupedEntriesProvider);
      ref.invalidate(monthlyTotalsProvider);

      final failed = result.failedRows.keys.toSet();
      final successful = selected
          .where((draft) => !failed.contains(draft))
          .toSet();
      setState(() {
        _drafts.removeWhere(successful.contains);
        for (final entry in result.failedRows.entries) {
          entry.key
            ..selected = false
            ..issues.add(
              ImportIssue(
                message: 'Database import failed: ${entry.value}',
                severity: ImportIssueSeverity.error,
              ),
            );
        }
      });

      final skipped = _drafts.length - result.failedRows.length;
      await showCupertinoDialog<void>(
        context: context,
        builder: (dialogContext) => CupertinoAlertDialog(
          title: const Text('Import complete'),
          content: Text(
            '${result.imported} imported\n'
            '${result.failedRows.length} failed\n'
            '$skipped not selected',
          ),
          actions: [
            CupertinoDialogAction(
              isDefaultAction: true,
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('Done'),
            ),
          ],
        ),
      );
      if (!mounted) return;
      if (_drafts.isEmpty) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) await _showMessage('Import failed', '$error');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _showMessage(String title, String message) {
    return showCupertinoDialog<void>(
      context: context,
      builder: (dialogContext) => CupertinoAlertDialog(
        title: Text(title),
        content: Text(message),
        actions: [
          CupertinoDialogAction(
            isDefaultAction: true,
            onPressed: () => Navigator.pop(dialogContext),
            child: const Text('OK'),
          ),
        ],
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final selectedReady = _drafts
        .where((draft) => draft.selected && !draft.hasErrors)
        .length;
    return CupertinoPageScaffold(
      backgroundColor: const Color(0xFFF2F2F7),
      navigationBar: CupertinoNavigationBar(
        middle: Text(
          _stage == _ImportStage.review
              ? (_fileName ?? 'Import')
              : 'Import Spreadsheet',
          overflow: TextOverflow.ellipsis,
        ),
        trailing: _stage == _ImportStage.review
            ? CupertinoButton(
                padding: EdgeInsets.zero,
                onPressed: _busy || selectedReady == 0
                    ? null
                    : _importReadyRows,
                child: Text('Import ($selectedReady)'),
              )
            : null,
      ),
      child: SafeArea(
        child: Stack(
          children: [
            switch (_stage) {
              _ImportStage.chooseFile => _buildFileChooser(),
              _ImportStage.selectSheets => _buildSheetSelector(),
              _ImportStage.review => _buildReview(),
            },
            if (_busy)
              Positioned.fill(
                child: ColoredBox(
                  color: CupertinoColors.systemBackground.withValues(
                    alpha: 0.72,
                  ),
                  child: const Center(
                    child: CupertinoActivityIndicator(radius: 16),
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }

  Widget _buildFileChooser() {
    return Center(
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 420),
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const Icon(
                CupertinoIcons.doc_text_search,
                size: 52,
                color: CupertinoColors.systemBlue,
              ),
              const SizedBox(height: 20),
              const Text(
                'CSV, TSV, Excel, or ODS',
                style: TextStyle(fontSize: 17, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 18),
              CupertinoButton.filled(
                onPressed: _busy ? null : _pickFile,
                child: const Text('Choose Spreadsheet'),
              ),
              const SizedBox(height: 10),
              CupertinoButton(
                onPressed: _busy ? null : _exportTemplate,
                child: const Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Icon(CupertinoIcons.arrow_down_doc, size: 18),
                    SizedBox(width: 8),
                    Text('Export Template'),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _buildSheetSelector() {
    return Column(
      children: [
        Expanded(
          child: ListView.separated(
            padding: const EdgeInsets.symmetric(vertical: 12),
            itemCount: _tables.length,
            separatorBuilder: (_, __) => const SizedBox(height: 1),
            itemBuilder: (context, index) {
              final table = _tables[index];
              final selected = _selectedSheets.contains(table.name);
              return Container(
                color: CupertinoColors.systemBackground,
                padding: const EdgeInsets.symmetric(
                  horizontal: 16,
                  vertical: 10,
                ),
                child: Row(
                  children: [
                    const Icon(CupertinoIcons.table, size: 20),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            table.name,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          Text(
                            '${table.rows.length} rows',
                            style: const TextStyle(
                              fontSize: 13,
                              color: CupertinoColors.secondaryLabel,
                            ),
                          ),
                        ],
                      ),
                    ),
                    CupertinoSwitch(
                      value: selected,
                      onChanged: (value) => setState(() {
                        value
                            ? _selectedSheets.add(table.name)
                            : _selectedSheets.remove(table.name);
                      }),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: SizedBox(
            width: double.infinity,
            child: CupertinoButton.filled(
              onPressed: _selectedSheets.isEmpty || _busy
                  ? null
                  : _prepareReview,
              child: const Text('Continue'),
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildReview() {
    final errors = _drafts.where((draft) => draft.hasErrors).length;
    final warnings = _drafts
        .where((draft) => !draft.hasErrors && draft.hasWarnings)
        .length;
    final ready = _drafts.where((draft) => !draft.hasErrors).length;
    final visible = _drafts.where((draft) {
      return switch (_filter) {
        _ReviewFilter.all => true,
        _ReviewFilter.needsReview => draft.hasErrors || draft.hasWarnings,
        _ReviewFilter.ready => !draft.hasErrors,
      };
    }).toList();

    return CustomScrollView(
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(12, 12, 12, 8),
            child: Column(
              children: [
                Row(
                  children: [
                    Expanded(
                      child: _SummaryCell(
                        label: 'Ready',
                        count: ready,
                        color: CupertinoColors.activeGreen,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _SummaryCell(
                        label: 'Warnings',
                        count: warnings,
                        color: CupertinoColors.systemOrange,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _SummaryCell(
                        label: 'Errors',
                        count: errors,
                        color: CupertinoColors.systemRed,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: CupertinoSlidingSegmentedControl<_ReviewFilter>(
                    groupValue: _filter,
                    children: const {
                      _ReviewFilter.all: Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Text('All'),
                      ),
                      _ReviewFilter.needsReview: Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Text('Review'),
                      ),
                      _ReviewFilter.ready: Padding(
                        padding: EdgeInsets.symmetric(horizontal: 8),
                        child: Text('Ready'),
                      ),
                    },
                    onValueChanged: (value) {
                      if (value != null) setState(() => _filter = value);
                    },
                  ),
                ),
              ],
            ),
          ),
        ),
        if (visible.isEmpty)
          const SliverFillRemaining(
            hasScrollBody: false,
            child: Center(child: Text('No rows in this view.')),
          )
        else
          SliverList.builder(
            itemCount: visible.length,
            itemBuilder: (context, index) => _buildDraftRow(visible[index]),
          ),
        const SliverToBoxAdapter(child: SizedBox(height: 20)),
      ],
    );
  }

  Widget _buildDraftRow(ImportEntryDraft draft) {
    final statusColor = draft.hasErrors
        ? CupertinoColors.systemRed
        : draft.hasWarnings
        ? CupertinoColors.systemOrange
        : CupertinoColors.activeGreen;
    final account =
        accountById(_accounts, draft.accountId)?.name ?? draft.accountName;
    final amount = draft.amount == null
        ? 'No amount'
        : _amountFormat.format(draft.amount);
    return Container(
      margin: const EdgeInsets.fromLTRB(12, 4, 12, 4),
      decoration: BoxDecoration(
        color: CupertinoColors.systemBackground,
        borderRadius: BorderRadius.circular(8),
        border: Border.all(
          color: CupertinoColors.separator.withValues(alpha: 0.25),
        ),
      ),
      child: CupertinoButton(
        padding: const EdgeInsets.all(12),
        borderRadius: BorderRadius.circular(8),
        onPressed: () => _editDraft(draft),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.only(top: 3),
              child: Icon(
                draft.hasErrors
                    ? CupertinoIcons.exclamationmark_circle_fill
                    : draft.hasWarnings
                    ? CupertinoIcons.exclamationmark_triangle_fill
                    : CupertinoIcons.check_mark_circled_solid,
                size: 20,
                color: statusColor,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    account.trim().isEmpty ? 'Account required' : account,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: CupertinoColors.label,
                    ),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    '${draft.date == null ? 'Invalid date' : _dateFormat.format(draft.date!)}  •  $amount',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 13,
                      color: CupertinoColors.secondaryLabel,
                    ),
                  ),
                  if (draft.description.trim().isNotEmpty) ...[
                    const SizedBox(height: 3),
                    Text(
                      draft.description,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 13,
                        color: CupertinoColors.secondaryLabel,
                      ),
                    ),
                  ],
                  if (draft.issues.isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      draft.issues.first.message,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(fontSize: 12, color: statusColor),
                    ),
                  ],
                  const SizedBox(height: 4),
                  Text(
                    '${draft.sourceSheet} • row ${draft.sourceRow}',
                    style: const TextStyle(
                      fontSize: 11,
                      color: CupertinoColors.tertiaryLabel,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(width: 8),
            CupertinoSwitch(
              value: draft.selected && !draft.hasErrors,
              onChanged: draft.hasErrors
                  ? null
                  : (value) => setState(() => draft.selected = value),
            ),
          ],
        ),
      ),
    );
  }
}

class _SummaryCell extends StatelessWidget {
  const _SummaryCell({
    required this.label,
    required this.count,
    required this.color,
  });

  final String label;
  final int count;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 10),
      decoration: BoxDecoration(
        color: CupertinoColors.systemBackground,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Column(
        children: [
          Text(
            '$count',
            style: TextStyle(
              fontSize: 20,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
          const SizedBox(height: 2),
          Text(
            label,
            style: const TextStyle(
              fontSize: 12,
              color: CupertinoColors.secondaryLabel,
            ),
          ),
        ],
      ),
    );
  }
}

class SpreadsheetColumnMappingScreen extends StatefulWidget {
  const SpreadsheetColumnMappingScreen({super.key, required this.table});

  final SpreadsheetTable table;

  @override
  State<SpreadsheetColumnMappingScreen> createState() =>
      _SpreadsheetColumnMappingScreenState();
}

class _SpreadsheetColumnMappingScreenState
    extends State<SpreadsheetColumnMappingScreen> {
  late ImportColumnMapping _mapping;

  static const _fields = <(String, String, bool)>[
    ('date', 'Date', true),
    ('description', 'Description', false),
    ('account', 'AC/Ledger', true),
    ('receipt', 'Receipt', false),
    ('expense', 'Expense', false),
    ('type', 'Type', false),
    ('amount', 'Amount', false),
  ];

  @override
  void initState() {
    super.initState();
    _mapping =
        SpreadsheetImportParser.suggestMapping(widget.table) ??
        const ImportColumnMapping(headerRow: 0);
  }

  List<Object?> get _headers {
    if (_mapping.headerRow >= widget.table.rows.length) return const [];
    return widget.table.rows[_mapping.headerRow];
  }

  int? _indexFor(String field) => switch (field) {
    'date' => _mapping.date,
    'description' => _mapping.description,
    'account' => _mapping.account,
    'receipt' => _mapping.receipt,
    'expense' => _mapping.expense,
    'type' => _mapping.type,
    'amount' => _mapping.amount,
    _ => null,
  };

  void _setIndex(String field, int? value) {
    setState(() {
      _mapping = ImportColumnMapping(
        headerRow: _mapping.headerRow,
        date: field == 'date' ? value : _mapping.date,
        description: field == 'description' ? value : _mapping.description,
        account: field == 'account' ? value : _mapping.account,
        receipt: field == 'receipt' ? value : _mapping.receipt,
        expense: field == 'expense' ? value : _mapping.expense,
        type: field == 'type' ? value : _mapping.type,
        amount: field == 'amount' ? value : _mapping.amount,
      );
    });
  }

  Future<void> _chooseHeaderRow() async {
    final limit = widget.table.rows.length.clamp(0, 20);
    final selected = await showCupertinoModalPopup<int>(
      context: context,
      builder: (popupContext) => CupertinoActionSheet(
        title: const Text('Header Row'),
        actions: [
          for (var index = 0; index < limit; index++)
            CupertinoActionSheetAction(
              onPressed: () => Navigator.pop(popupContext, index),
              child: Text(
                'Row ${index + 1}: ${_rowPreview(widget.table.rows[index])}',
              ),
            ),
        ],
        cancelButton: CupertinoActionSheetAction(
          onPressed: () => Navigator.pop(popupContext),
          child: const Text('Cancel'),
        ),
      ),
    );
    if (selected != null) {
      setState(() => _mapping = ImportColumnMapping(headerRow: selected));
    }
  }

  Future<void> _chooseColumn(String field, String label, bool required) async {
    final selected = await showCupertinoModalPopup<int>(
      context: context,
      builder: (popupContext) => CupertinoActionSheet(
        title: Text(label),
        actions: [
          if (!required)
            CupertinoActionSheetAction(
              onPressed: () => Navigator.pop(popupContext, -1),
              child: const Text('Not mapped'),
            ),
          for (var index = 0; index < _headers.length; index++)
            CupertinoActionSheetAction(
              onPressed: () => Navigator.pop(popupContext, index),
              child: Text('${_columnName(index)}  ${_headers[index] ?? ''}'),
            ),
        ],
        cancelButton: CupertinoActionSheetAction(
          onPressed: () => Navigator.pop(popupContext),
          child: const Text('Cancel'),
        ),
      ),
    );
    if (selected != null) _setIndex(field, selected < 0 ? null : selected);
  }

  void _finish() {
    if (!_mapping.isComplete) {
      showCupertinoDialog<void>(
        context: context,
        builder: (dialogContext) => CupertinoAlertDialog(
          title: const Text('Mapping incomplete'),
          content: const Text(
            'Map Date and AC/Ledger, then map Receipt/Expense or Type and Amount.',
          ),
          actions: [
            CupertinoDialogAction(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }
    Navigator.pop(context, _mapping);
  }

  @override
  Widget build(BuildContext context) {
    return CupertinoPageScaffold(
      backgroundColor: const Color(0xFFF2F2F7),
      navigationBar: CupertinoNavigationBar(
        middle: Text(widget.table.name),
        trailing: CupertinoButton(
          padding: EdgeInsets.zero,
          onPressed: _finish,
          child: const Text('Done'),
        ),
      ),
      child: SafeArea(
        child: ListView(
          padding: const EdgeInsets.symmetric(vertical: 16),
          children: [
            _MappingRow(
              label: 'Header row',
              value: 'Row ${_mapping.headerRow + 1}',
              onPressed: _chooseHeaderRow,
            ),
            const SizedBox(height: 12),
            for (final field in _fields)
              _MappingRow(
                label: '${field.$2}${field.$3 ? ' *' : ''}',
                value: _columnLabel(_indexFor(field.$1)),
                onPressed: () => _chooseColumn(field.$1, field.$2, field.$3),
              ),
          ],
        ),
      ),
    );
  }

  String _columnLabel(int? index) {
    if (index == null || index >= _headers.length) return 'Not mapped';
    return '${_columnName(index)}  ${_headers[index] ?? ''}';
  }

  static String _columnName(int index) {
    var value = index + 1;
    var result = '';
    while (value > 0) {
      value--;
      result = String.fromCharCode(65 + value % 26) + result;
      value ~/= 26;
    }
    return result;
  }

  static String _rowPreview(List<Object?> row) {
    final values = row
        .where((cell) => cell != null && '$cell'.trim().isNotEmpty)
        .take(3)
        .join(' | ');
    return values.isEmpty ? 'Blank' : values;
  }
}

class _MappingRow extends StatelessWidget {
  const _MappingRow({
    required this.label,
    required this.value,
    required this.onPressed,
  });

  final String label;
  final String value;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      color: CupertinoColors.systemBackground,
      child: CupertinoButton(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
        onPressed: onPressed,
        child: Row(
          children: [
            Expanded(
              child: Text(
                label,
                style: const TextStyle(color: CupertinoColors.label),
              ),
            ),
            const SizedBox(width: 12),
            Flexible(
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: CupertinoColors.secondaryLabel),
              ),
            ),
            const SizedBox(width: 6),
            const Icon(
              CupertinoIcons.chevron_right,
              size: 16,
              color: CupertinoColors.tertiaryLabel,
            ),
          ],
        ),
      ),
    );
  }
}

class _DraftEdit {
  const _DraftEdit({
    required this.date,
    required this.description,
    required this.account,
    required this.type,
    required this.amount,
  });

  final DateTime date;
  final String description;
  final AccountModel account;
  final String type;
  final double amount;
}

class SpreadsheetRowEditor extends StatefulWidget {
  const SpreadsheetRowEditor({
    super.key,
    required this.draft,
    required this.accounts,
  });

  final ImportEntryDraft draft;
  final List<AccountModel> accounts;

  @override
  State<SpreadsheetRowEditor> createState() => _SpreadsheetRowEditorState();
}

class _SpreadsheetRowEditorState extends State<SpreadsheetRowEditor> {
  late DateTime _date;
  late String _type;
  late TextEditingController _descriptionController;
  late TextEditingController _amountController;
  AccountModel? _account;

  @override
  void initState() {
    super.initState();
    _date = widget.draft.date ?? DateTime.now();
    _type = widget.draft.type ?? 'debit';
    _descriptionController = TextEditingController(
      text: widget.draft.description,
    );
    _amountController = TextEditingController(
      text: widget.draft.amount?.toStringAsFixed(2) ?? '',
    );
    _account = accountById(widget.accounts, widget.draft.accountId);
  }

  @override
  void dispose() {
    _descriptionController.dispose();
    _amountController.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    var selected = _date;
    final confirmed = await showCupertinoModalPopup<bool>(
      context: context,
      builder: (popupContext) => Container(
        height: 330,
        color: CupertinoColors.systemBackground.resolveFrom(popupContext),
        child: SafeArea(
          top: false,
          child: Column(
            children: [
              Align(
                alignment: Alignment.centerRight,
                child: CupertinoButton(
                  onPressed: () => Navigator.pop(popupContext, true),
                  child: const Text('Done'),
                ),
              ),
              Expanded(
                child: CupertinoDatePicker(
                  mode: CupertinoDatePickerMode.date,
                  initialDateTime: _date,
                  onDateTimeChanged: (value) => selected = value,
                ),
              ),
            ],
          ),
        ),
      ),
    );
    if (confirmed == true) setState(() => _date = selected);
  }

  Future<void> _pickAccount() async {
    final selected = await Navigator.of(context).push<AccountModel>(
      CupertinoPageRoute(
        builder: (_) => _AccountPickerScreen(
          accounts: widget.accounts,
          preferredYear: _date.year,
        ),
      ),
    );
    if (selected != null) setState(() => _account = selected);
  }

  void _save() {
    final amount = SpreadsheetImportParser.parseAmount(_amountController.text);
    if (_account == null || amount == null || amount <= 0) {
      showCupertinoDialog<void>(
        context: context,
        builder: (dialogContext) => CupertinoAlertDialog(
          title: const Text('Check this row'),
          content: Text(
            _account == null
                ? 'Select an account.'
                : 'Enter an amount greater than zero.',
          ),
          actions: [
            CupertinoDialogAction(
              onPressed: () => Navigator.pop(dialogContext),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }
    Navigator.pop(
      context,
      _DraftEdit(
        date: _date,
        description: _descriptionController.text,
        account: _account!,
        type: _type,
        amount: amount,
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return CupertinoPopupSurface(
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: MediaQuery.sizeOf(context).height * 0.88,
          child: Column(
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 4, 8, 4),
                child: Row(
                  children: [
                    CupertinoButton(
                      onPressed: () => Navigator.pop(context),
                      child: const Text('Cancel'),
                    ),
                    const Expanded(
                      child: Text(
                        'Edit Import Row',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                    CupertinoButton(
                      onPressed: _save,
                      child: const Text('Save'),
                    ),
                  ],
                ),
              ),
              Expanded(
                child: ListView(
                  padding: const EdgeInsets.fromLTRB(16, 8, 16, 24),
                  children: [
                    CupertinoSlidingSegmentedControl<String>(
                      groupValue: _type,
                      children: const {
                        'debit': Padding(
                          padding: EdgeInsets.symmetric(horizontal: 18),
                          child: Text('Receipt'),
                        ),
                        'credit': Padding(
                          padding: EdgeInsets.symmetric(horizontal: 18),
                          child: Text('Expense'),
                        ),
                      },
                      onValueChanged: (value) {
                        if (value != null) setState(() => _type = value);
                      },
                    ),
                    const SizedBox(height: 16),
                    _EditorButton(
                      label: 'Date',
                      value: DateFormat('dd MMM yyyy').format(_date),
                      icon: CupertinoIcons.calendar,
                      onPressed: _pickDate,
                    ),
                    const SizedBox(height: 8),
                    _EditorButton(
                      label: 'Account',
                      value: _account?.name ?? 'Select account',
                      icon: CupertinoIcons.list_bullet,
                      onPressed: _pickAccount,
                    ),
                    const SizedBox(height: 8),
                    CupertinoTextField(
                      controller: _amountController,
                      prefix: const Padding(
                        padding: EdgeInsets.only(left: 12),
                        child: Text('₹'),
                      ),
                      placeholder: 'Amount',
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      inputFormatters: [
                        FilteringTextInputFormatter.allow(RegExp(r'[0-9.,]')),
                      ],
                      padding: const EdgeInsets.all(14),
                    ),
                    const SizedBox(height: 8),
                    CupertinoTextField(
                      controller: _descriptionController,
                      placeholder: 'Description',
                      maxLines: 3,
                      minLines: 2,
                      padding: const EdgeInsets.all(14),
                    ),
                    if (widget.draft.issues.isNotEmpty) ...[
                      const SizedBox(height: 16),
                      for (final issue in widget.draft.issues)
                        Padding(
                          padding: const EdgeInsets.only(bottom: 6),
                          child: Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Icon(
                                issue.severity == ImportIssueSeverity.error
                                    ? CupertinoIcons.exclamationmark_circle_fill
                                    : CupertinoIcons
                                          .exclamationmark_triangle_fill,
                                size: 16,
                                color:
                                    issue.severity == ImportIssueSeverity.error
                                    ? CupertinoColors.systemRed
                                    : CupertinoColors.systemOrange,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  issue.message,
                                  style: const TextStyle(fontSize: 13),
                                ),
                              ),
                            ],
                          ),
                        ),
                    ],
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _EditorButton extends StatelessWidget {
  const _EditorButton({
    required this.label,
    required this.value,
    required this.icon,
    required this.onPressed,
  });

  final String label;
  final String value;
  final IconData icon;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        color: CupertinoColors.secondarySystemBackground.resolveFrom(context),
        borderRadius: BorderRadius.circular(8),
      ),
      child: CupertinoButton(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
        onPressed: onPressed,
        child: Row(
          children: [
            Icon(icon, size: 20),
            const SizedBox(width: 10),
            Text(label, style: const TextStyle(color: CupertinoColors.label)),
            const Spacer(),
            Flexible(
              child: Text(
                value,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(color: CupertinoColors.secondaryLabel),
              ),
            ),
            const SizedBox(width: 4),
            const Icon(CupertinoIcons.chevron_right, size: 16),
          ],
        ),
      ),
    );
  }
}

class _AccountPickerScreen extends StatefulWidget {
  const _AccountPickerScreen({
    required this.accounts,
    required this.preferredYear,
  });

  final List<AccountModel> accounts;
  final int preferredYear;

  @override
  State<_AccountPickerScreen> createState() => _AccountPickerScreenState();
}

class _AccountPickerScreenState extends State<_AccountPickerScreen> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final accounts =
        widget.accounts.where((account) {
          return account.name.toLowerCase().contains(_query.toLowerCase());
        }).toList()..sort((a, b) {
          final aPreferred = a.year == widget.preferredYear ? 0 : 1;
          final bPreferred = b.year == widget.preferredYear ? 0 : 1;
          final yearOrder = aPreferred.compareTo(bPreferred);
          return yearOrder != 0 ? yearOrder : a.name.compareTo(b.name);
        });
    return CupertinoPageScaffold(
      navigationBar: const CupertinoNavigationBar(
        middle: Text('Select Account'),
      ),
      child: SafeArea(
        child: Column(
          children: [
            Padding(
              padding: const EdgeInsets.all(12),
              child: CupertinoSearchTextField(
                onChanged: (value) => setState(() => _query = value),
              ),
            ),
            Expanded(
              child: ListView.builder(
                itemCount: accounts.length,
                itemBuilder: (context, index) {
                  final account = accounts[index];
                  return CupertinoButton(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 11,
                    ),
                    onPressed: () => Navigator.pop(context, account),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            account.name,
                            style: const TextStyle(
                              color: CupertinoColors.label,
                            ),
                          ),
                        ),
                        Text(
                          '${account.year}',
                          style: TextStyle(
                            color: account.year == widget.preferredYear
                                ? CupertinoColors.activeBlue
                                : CupertinoColors.secondaryLabel,
                          ),
                        ),
                      ],
                    ),
                  );
                },
              ),
            ),
          ],
        ),
      ),
    );
  }
}
