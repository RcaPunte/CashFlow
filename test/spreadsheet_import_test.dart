import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:cashledger/account/model/account_model.dart';
import 'package:cashledger/account/controller/account_controller.dart';
import 'package:cashledger/cash_book/import/cashbook_template_exporter.dart';
import 'package:cashledger/cash_book/import/spreadsheet_file_reader.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_models.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_parser.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_screen.dart';
import 'package:cashledger/cash_book/ui/cash_book_add_edit_screen.dart';
import 'package:excel_plus/excel_plus.dart';
import 'package:flutter/cupertino.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  final accounts = <AccountModel>[
    AccountModel(
      id: 'collection-2025',
      name: 'Collection',
      accountType: 'custom',
      year: 2025,
      userId: 'user-1',
    ),
    AccountModel(
      id: 'refreshment-2025',
      name: 'Refreshment',
      accountType: 'custom',
      year: 2025,
      userId: 'user-1',
    ),
    AccountModel(
      id: 'collection-2026',
      name: 'Collection',
      accountType: 'custom',
      year: 2026,
      userId: 'user-1',
    ),
  ];

  group('SpreadsheetImportParser', () {
    test('detects the supplied template and maps receipt/expense types', () {
      final table = SpreadsheetTable(
        name: 'Cash Book',
        rows: const [
          [null, null],
          ['Date', 'Description', 'AC/Ledger', 'Receipt', 'Expense'],
          ['1.11.2025', 'Meeting Collection', 'Collection', '700', null],
          ['2.11.2025', 'Meeting Refreshment', 'Refreshment', null, 500],
        ],
      );

      final mapping = SpreadsheetImportParser.detectMapping(table);
      expect(mapping, isNotNull);
      expect(mapping!.headerRow, 1);
      expect(mapping.account, 2);

      final drafts = SpreadsheetImportParser.parseTable(table, mapping);
      SpreadsheetImportParser.validateAll(drafts, accounts);

      expect(drafts, hasLength(2));
      expect(drafts[0].date, DateTime(2025, 11, 1));
      expect(drafts[0].type, 'debit');
      expect(drafts[0].amount, 700);
      expect(drafts[0].accountId, 'collection-2025');
      expect(drafts[0].hasErrors, isFalse);
      expect(drafts[1].type, 'credit');
      expect(drafts[1].amount, 500);
      expect(drafts[1].accountId, 'refreshment-2025');
    });

    test('supports reordered Type and Amount columns', () {
      final table = SpreadsheetTable(
        name: 'Entries',
        rows: const [
          ['Amount', 'Ledger', 'Type', 'Date', 'Narration'],
          ['₹1,200.50', 'Collection', 'Receipt', '2025-11-03', 'Donation'],
        ],
      );

      final mapping = SpreadsheetImportParser.detectMapping(table)!;
      final drafts = SpreadsheetImportParser.parseTable(table, mapping);
      SpreadsheetImportParser.validateAll(drafts, accounts);

      expect(drafts.single.type, 'debit');
      expect(drafts.single.amount, 1200.50);
      expect(drafts.single.hasErrors, isFalse);
    });

    test('keeps valid rows ready while invalid rows require review', () {
      final table = SpreadsheetTable(
        name: 'Mixed',
        rows: const [
          ['Date', 'Description', 'Account', 'Receipt', 'Expense'],
          ['1/11/2025', 'Valid', 'Collection', 100, null],
          ['not-a-date', '', 'Missing account', null, -10],
        ],
      );

      final mapping = SpreadsheetImportParser.detectMapping(table)!;
      final drafts = SpreadsheetImportParser.parseTable(table, mapping);
      SpreadsheetImportParser.validateAll(drafts, accounts);

      expect(drafts.first.selected, isTrue);
      expect(drafts.first.hasErrors, isFalse);
      expect(drafts.last.selected, isFalse);
      expect(drafts.last.hasErrors, isTrue);
      expect(
        drafts.last.issues.map((issue) => issue.field),
        containsAll(<String?>['date', 'account', 'amount']),
      );
    });

    test('marks repeated rows as possible duplicates and skips later row', () {
      final first = ImportEntryDraft(
        sourceSheet: 'Sheet1',
        sourceRow: 2,
        date: DateTime(2025, 11, 1),
        description: 'Same',
        accountName: 'Collection',
        receipt: 100,
      );
      final second = ImportEntryDraft(
        sourceSheet: 'Sheet1',
        sourceRow: 3,
        date: DateTime(2025, 11, 1),
        description: 'Same',
        accountName: 'Collection',
        receipt: 100,
      );

      SpreadsheetImportParser.validateAll([first, second], accounts);

      expect(first.selected, isTrue);
      expect(second.selected, isFalse);
      expect(second.hasWarnings, isTrue);
      expect(second.issues.single.message, contains('duplicate'));
    });

    test('builds the unchanged Supabase entries payload contract', () {
      final draft = ImportEntryDraft(
        sourceSheet: 'Sheet1',
        sourceRow: 2,
        date: DateTime(2025, 11, 1),
        description: 'Meeting Collection',
        accountName: 'Collection',
        accountId: 'collection-2025',
        receipt: 700,
      );

      expect(draft.toPayload('user-1'), {
        'user_id': 'user-1',
        'date': '2025-11-01T00:00:00.000',
        'amount': 700.0,
        'type': 'debit',
        'description': 'Meeting Collection',
        'account_id': 'collection-2025',
      });
    });
  });

  group('SpreadsheetFileReader', () {
    test(
      'exports an importable XLSX template with current-year accounts',
      () async {
        final bytes = CashbookTemplateExporter.createTemplateBytes(
          year: 2025,
          accounts: accounts,
        );

        final tables = await SpreadsheetFileReader().read(
          'cashbook_import_template_2025.xlsx',
          Uint8List.fromList(bytes),
        );
        final cashBook = tables.firstWhere(
          (table) => table.name == 'Cash Book',
        );
        final accountSheet = tables.firstWhere(
          (table) => table.name == 'Accounts',
        );

        expect(cashBook.rows.first, [
          'Date',
          'Description',
          'AC/Ledger',
          'Receipt',
          'Expense',
        ]);
        expect(SpreadsheetImportParser.detectMapping(cashBook), isNotNull);
        expect(
          accountSheet.rows.skip(1).map((row) => row.first),
          containsAll(['Collection', 'Refreshment']),
        );
        expect(
          accountSheet.rows.skip(1).every((row) => (row[1] as num) == 2025),
          isTrue,
        );
      },
    );

    test('reads UTF-8 CSV and TSV files', () async {
      final reader = SpreadsheetFileReader();
      final csv = await reader.read(
        'cash.csv',
        Uint8List.fromList(
          utf8.encode('Date,Account,Receipt\n1.11.2025,Collection,700'),
        ),
      );
      final tsv = await reader.read(
        'cash.tsv',
        Uint8List.fromList(
          utf8.encode('Date\tAccount\tExpense\n2.11.2025\tRefreshment\t500'),
        ),
      );

      expect(csv.single.rows[1], ['1.11.2025', 'Collection', '700']);
      expect(tsv.single.rows[1], ['2.11.2025', 'Refreshment', '500']);
    });

    test('reads XLSX workbooks with typed values', () async {
      final workbook = Excel.createExcel();
      final sheet = workbook['Sheet1'];
      sheet.cell(CellIndex.indexByString('A1')).value = TextCellValue('Date');
      sheet.cell(CellIndex.indexByString('B1')).value = TextCellValue(
        'Account',
      );
      sheet.cell(CellIndex.indexByString('C1')).value = TextCellValue(
        'Receipt',
      );
      sheet.cell(CellIndex.indexByString('A2')).value = DateCellValue(
        year: 2025,
        month: 11,
        day: 1,
      );
      sheet.cell(CellIndex.indexByString('B2')).value = TextCellValue(
        'Collection',
      );
      sheet.cell(CellIndex.indexByString('C2')).value = const IntCellValue(700);

      final bytes = Uint8List.fromList(workbook.save()!);
      final tables = await SpreadsheetFileReader().read('cash.xlsx', bytes);

      expect(tables.single.name, 'Sheet1');
      expect(tables.single.rows[1][0], DateTime(2025, 11, 1));
      expect(tables.single.rows[1][2], 700);
    });

    test('reads ODS sheets and values', () async {
      const content = '''<?xml version="1.0" encoding="UTF-8"?>
<office:document-content
 xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"
 xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"
 xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0">
 <office:body><office:spreadsheet>
  <table:table table:name="Cash Book">
   <table:table-row>
    <table:table-cell office:value-type="string"><text:p>Date</text:p></table:table-cell>
    <table:table-cell office:value-type="string"><text:p>Account</text:p></table:table-cell>
    <table:table-cell office:value-type="string"><text:p>Expense</text:p></table:table-cell>
   </table:table-row>
   <table:table-row>
    <table:table-cell office:value-type="date" office:date-value="2025-11-02"><text:p>02/11/2025</text:p></table:table-cell>
    <table:table-cell office:value-type="string"><text:p>Refreshment</text:p></table:table-cell>
    <table:table-cell office:value-type="float" office:value="500"><text:p>500</text:p></table:table-cell>
   </table:table-row>
  </table:table>
 </office:spreadsheet></office:body>
</office:document-content>''';
      final archive = Archive()
        ..addFile(ArchiveFile.string('content.xml', content))
        ..addFile(ArchiveFile.string('META-INF/manifest.xml', '<manifest/>'));
      final bytes = Uint8List.fromList(ZipEncoder().encode(archive));

      final tables = await SpreadsheetFileReader().read('cash.ods', bytes);

      expect(tables.single.name, 'Cash Book');
      expect(tables.single.rows[1][0], DateTime(2025, 11, 2));
      expect(tables.single.rows[1][2], 500);
    });

    test('explains how to handle Apple Numbers files', () async {
      final reader = SpreadsheetFileReader();
      expect(
        () => reader.read('cash.numbers', Uint8List.fromList([1])),
        throwsA(
          isA<SpreadsheetReadException>().having(
            (error) => error.message,
            'message',
            contains('Export the file as XLSX or CSV'),
          ),
        ),
      );
    });
  });

  testWidgets('row editor exposes all fields needed to repair a row', (
    tester,
  ) async {
    final draft = ImportEntryDraft(
      sourceSheet: 'Sheet1',
      sourceRow: 2,
      date: DateTime(2025, 11, 1),
      description: 'Meeting Collection',
      accountName: 'Collection',
      accountId: 'collection-2025',
      receipt: 700,
    );

    await tester.pumpWidget(
      CupertinoApp(
        home: SpreadsheetRowEditor(draft: draft, accounts: accounts),
      ),
    );

    expect(find.text('Edit Import Row'), findsOneWidget);
    expect(find.text('Receipt'), findsOneWidget);
    expect(find.text('Expense'), findsOneWidget);
    expect(find.text('01 Nov 2025'), findsOneWidget);
    expect(find.text('Collection'), findsOneWidget);
    expect(find.byType(CupertinoTextField), findsNWidgets(2));
  });

  testWidgets('new entry screen exposes the spreadsheet import button', (
    tester,
  ) async {
    await tester.pumpWidget(
      ProviderScope(
        overrides: [accountsListProvider.overrideWith((ref) async => accounts)],
        child: const CupertinoApp(home: AddEntryScreen()),
      ),
    );
    await tester.pumpAndSettle();

    expect(find.byIcon(CupertinoIcons.tray_arrow_down), findsOneWidget);
  });
}
