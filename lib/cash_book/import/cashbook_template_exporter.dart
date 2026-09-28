import 'dart:io';

import 'package:cashledger/account/model/account_model.dart';
import 'package:flutter/foundation.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import 'package:syncfusion_flutter_xlsio/xlsio.dart' as xlsio;

class CashbookTemplateExporter {
  static const _mimeType =
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  static List<int> createTemplateBytes({
    required int year,
    required List<AccountModel> accounts,
  }) {
    final workbook = xlsio.Workbook(2);
    final entrySheet = workbook.worksheets[0]..name = 'Cash Book';
    final accountSheet = workbook.worksheets[1]..name = 'Accounts';

    const headers = ['Date', 'Description', 'AC/Ledger', 'Receipt', 'Expense'];
    for (var index = 0; index < headers.length; index++) {
      entrySheet.getRangeByIndex(1, index + 1).setText(headers[index]);
    }

    final headerRange = entrySheet.getRangeByName('A1:E1');
    headerRange.cellStyle
      ..bold = true
      ..fontColor = '#FFFFFF'
      ..backColor = '#1F4E78'
      ..hAlign = xlsio.HAlignType.center
      ..vAlign = xlsio.VAlignType.center;
    headerRange.rowHeight = 24;
    entrySheet.getRangeByName('D1').cellStyle.backColor = '#217346';
    entrySheet.getRangeByName('E1').cellStyle.backColor = '#C43D3D';

    entrySheet.getRangeByName('A2:A501').numberFormat = 'dd.mm.yyyy';
    entrySheet.getRangeByName('D2:E501').numberFormat = '#,##0.00';
    entrySheet.getRangeByName('A2:E501').rowHeight = 20;
    entrySheet.getRangeByName('A2').freezePanes();
    entrySheet.autoFilters.filterRange = entrySheet.getRangeByName('A1:E501');

    entrySheet.getRangeByName('A1:A501').columnWidth = 14;
    entrySheet.getRangeByName('B1:B501').columnWidth = 34;
    entrySheet.getRangeByName('C1:C501').columnWidth = 28;
    entrySheet.getRangeByName('D1:E501').columnWidth = 16;

    accountSheet.getRangeByName('A1').setText('AC/Ledger');
    accountSheet.getRangeByName('B1').setText('Year');
    accountSheet.getRangeByName('A1:B1').cellStyle
      ..bold = true
      ..fontColor = '#FFFFFF'
      ..backColor = '#1F4E78';

    final yearAccounts =
        accounts.where((account) => account.year == year).toList()..sort(
          (a, b) => a.name.toLowerCase().compareTo(b.name.toLowerCase()),
        );
    for (var index = 0; index < yearAccounts.length; index++) {
      final row = index + 2;
      accountSheet.getRangeByIndex(row, 1).setText(yearAccounts[index].name);
      accountSheet.getRangeByIndex(row, 2).setNumber(year.toDouble());
    }
    accountSheet.getRangeByName('A1:A${yearAccounts.length + 1}').columnWidth =
        30;
    accountSheet.getRangeByName('B1:B${yearAccounts.length + 1}').columnWidth =
        12;
    accountSheet.getRangeByName('A2').freezePanes();

    if (yearAccounts.isNotEmpty) {
      final accountValidation = entrySheet
          .getRangeByName('C2:C501')
          .dataValidation;
      accountValidation
        ..dataRange = accountSheet.getRangeByName(
          'A2:A${yearAccounts.length + 1}',
        )
        ..isEmptyCellAllowed = true
        ..showPromptBox = true
        ..promptBoxTitle = 'AC/Ledger'
        ..promptBoxText = 'Select an account for $year.'
        ..showErrorBox = false;
    }

    final bytes = workbook.saveAsStream();
    workbook.dispose();
    return bytes;
  }

  static Future<void> export({
    required int year,
    required List<AccountModel> accounts,
  }) async {
    final bytes = createTemplateBytes(year: year, accounts: accounts);
    final fileName = 'cashbook_import_template_$year.xlsx';

    if (kIsWeb) {
      await SharePlus.instance.share(
        ShareParams(
          files: [
            XFile.fromData(
              Uint8List.fromList(bytes),
              name: fileName,
              mimeType: _mimeType,
            ),
          ],
          text: 'Cash Book import template ($year)',
        ),
      );
      return;
    }

    final directory = await getTemporaryDirectory();
    final file = File('${directory.path}/$fileName');
    await file.writeAsBytes(bytes, flush: true);
    await SharePlus.instance.share(
      ShareParams(
        files: [XFile(file.path, mimeType: _mimeType)],
        text: 'Cash Book import template ($year)',
      ),
    );
  }
}
