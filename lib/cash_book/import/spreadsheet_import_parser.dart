import 'package:cashledger/account/model/account_model.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_models.dart';
import 'package:intl/intl.dart';

class SpreadsheetImportParser {
  static const _headerAliases = <String, Set<String>>{
    'date': {'date', 'transactiondate', 'entrydate', 'dt'},
    'description': {
      'description',
      'details',
      'narration',
      'particulars',
      'remarks',
      'memo',
    },
    'account': {
      'acledger',
      'accountledger',
      'account',
      'ledger',
      'ac',
      'accountname',
    },
    'receipt': {'receipt', 'receipts', 'debit', 'income', 'moneyin'},
    'expense': {'expense', 'expenses', 'credit', 'payment', 'moneyout'},
    'type': {'type', 'transactiontype', 'entrytype'},
    'amount': {'amount', 'value', 'total'},
  };

  static ImportColumnMapping? detectMapping(SpreadsheetTable table) {
    final mapping = suggestMapping(table);
    return mapping?.isComplete == true ? mapping : null;
  }

  static ImportColumnMapping? suggestMapping(SpreadsheetTable table) {
    ImportColumnMapping? best;
    var bestScore = -1;
    final rowCount = table.rows.length < 20 ? table.rows.length : 20;

    for (var rowIndex = 0; rowIndex < rowCount; rowIndex++) {
      final row = table.rows[rowIndex];
      final columns = <String, int>{};
      for (var column = 0; column < row.length; column++) {
        final header = normalizeImportText('${row[column] ?? ''}');
        if (header.isEmpty) continue;
        for (final entry in _headerAliases.entries) {
          if (entry.value.contains(header)) {
            columns.putIfAbsent(entry.key, () => column);
          }
        }
      }

      final mapping = ImportColumnMapping(
        headerRow: rowIndex,
        date: columns['date'],
        description: columns['description'],
        account: columns['account'],
        receipt: columns['receipt'],
        expense: columns['expense'],
        type: columns['type'],
        amount: columns['amount'],
      );
      final score = columns.length + (mapping.isComplete ? 20 : 0);
      if (score > bestScore) {
        best = mapping;
        bestScore = score;
      }
    }

    return best;
  }

  static List<ImportEntryDraft> parseTable(
    SpreadsheetTable table,
    ImportColumnMapping mapping,
  ) {
    final drafts = <ImportEntryDraft>[];
    for (
      var rowIndex = mapping.headerRow + 1;
      rowIndex < table.rows.length;
      rowIndex++
    ) {
      final row = table.rows[rowIndex];
      if (_isBlankRow(row)) continue;

      final dateValue = _cell(row, mapping.date);
      final accountValue = _cell(row, mapping.account);
      final descriptionValue = _cell(row, mapping.description);
      var receiptValue = _cell(row, mapping.receipt);
      var expenseValue = _cell(row, mapping.expense);
      var formulaMissing = <Object?>[
        dateValue,
        accountValue,
        receiptValue,
        expenseValue,
      ].any((value) => value is SpreadsheetFormulaWithoutValue);

      if (mapping.type != null && mapping.amount != null) {
        final typeValue = _plainText(_cell(row, mapping.type));
        final amountValue = _cell(row, mapping.amount);
        formulaMissing =
            formulaMissing || amountValue is SpreadsheetFormulaWithoutValue;
        final normalizedType = normalizeImportText(typeValue);
        if ({
          'receipt',
          'debit',
          'income',
          'moneyin',
          'in',
        }.contains(normalizedType)) {
          receiptValue = amountValue;
          expenseValue = null;
        } else if ({
          'expense',
          'credit',
          'payment',
          'moneyout',
          'out',
        }.contains(normalizedType)) {
          expenseValue = amountValue;
          receiptValue = null;
        }
      }

      drafts.add(
        ImportEntryDraft(
          sourceSheet: table.name,
          sourceRow: rowIndex + 1,
          date: parseDate(dateValue),
          description: _plainText(descriptionValue),
          accountName: _plainText(accountValue),
          receipt: parseAmount(receiptValue),
          expense: parseAmount(expenseValue),
          hasFormulaWithoutValue: formulaMissing,
        ),
      );
    }
    return drafts;
  }

  static DateTime? parseDate(Object? value) {
    if (value is DateTime) return DateTime(value.year, value.month, value.day);
    if (value is num) {
      if (value <= 0 || value > 2958465) return null;
      return DateTime(1899, 12, 30).add(Duration(days: value.floor()));
    }
    if (value is SpreadsheetFormulaWithoutValue) return null;

    final text = '$value'.trim();
    if (text.isEmpty || text == 'null') return null;
    final numericDate = double.tryParse(text);
    if (numericDate != null && numericDate > 59 && numericDate <= 2958465) {
      return DateTime(1899, 12, 30).add(Duration(days: numericDate.floor()));
    }
    final isoDate = DateTime.tryParse(text);
    if (isoDate != null) {
      return DateTime(isoDate.year, isoDate.month, isoDate.day);
    }

    const formats = <String>[
      'd.M.yyyy',
      'd/M/yyyy',
      'd-M-yyyy',
      'yyyy/M/d',
      'd MMM yyyy',
      'd MMMM yyyy',
      'MMM d, yyyy',
      'MMMM d, yyyy',
    ];
    for (final format in formats) {
      try {
        final parsed = DateFormat(format).parseStrict(text);
        return DateTime(parsed.year, parsed.month, parsed.day);
      } on FormatException {
        // Try the next supported date format.
      }
    }
    return null;
  }

  static double? parseAmount(Object? value) {
    if (value is num) return value.toDouble();
    if (value is SpreadsheetFormulaWithoutValue) return null;
    var text = '$value'.trim();
    if (text.isEmpty || text == 'null') return null;
    final negative = text.startsWith('(') && text.endsWith(')');
    text = text.replaceAll(RegExp(r'[^0-9.\-]'), '');
    final parsed = double.tryParse(text);
    if (parsed == null) return null;
    return negative ? -parsed.abs() : parsed;
  }

  static void validateAll(
    List<ImportEntryDraft> drafts,
    List<AccountModel> accounts, {
    Set<String> existingSignatures = const {},
  }) {
    final seen = <String>{};
    final years = drafts
        .map((draft) => draft.date?.year)
        .whereType<int>()
        .toSet();
    for (final draft in drafts) {
      _validateDraft(
        draft,
        accounts,
        existingSignatures: existingSignatures,
        seenSignatures: seen,
        mixedYears: years.length > 1,
      );
    }
  }

  static void _validateDraft(
    ImportEntryDraft draft,
    List<AccountModel> accounts, {
    required Set<String> existingSignatures,
    required Set<String> seenSignatures,
    required bool mixedYears,
  }) {
    draft.issues.clear();

    if (draft.date == null) {
      draft.issues.add(
        const ImportIssue(
          message: 'Date is missing or invalid.',
          severity: ImportIssueSeverity.error,
          field: 'date',
        ),
      );
    }

    if (draft.description.trim().isEmpty) {
      draft.issues.add(
        const ImportIssue(
          message: 'Description is blank.',
          severity: ImportIssueSeverity.warning,
          field: 'description',
        ),
      );
    }

    final selectedAccount = accountById(accounts, draft.accountId);
    if (selectedAccount == null) {
      draft.accountId = null;
      final normalizedName = normalizeImportText(draft.accountName);
      final matching = accounts.where((account) {
        return normalizeImportText(account.name) == normalizedName &&
            (draft.date == null || account.year == draft.date!.year);
      }).toList();
      if (matching.length == 1) {
        draft.accountId = matching.single.id;
        draft.accountName = matching.single.name;
      } else {
        draft.issues.add(
          ImportIssue(
            message: normalizedName.isEmpty
                ? 'Account is missing.'
                : matching.isEmpty
                ? 'No matching account was found.'
                : 'More than one account matches this name.',
            severity: ImportIssueSeverity.error,
            field: 'account',
          ),
        );
      }
    } else {
      draft.accountName = selectedAccount.name;
      if (draft.date != null && selectedAccount.year != draft.date!.year) {
        draft.issues.add(
          ImportIssue(
            message:
                'Account belongs to ${selectedAccount.year}, not ${draft.date!.year}.',
            severity: ImportIssueSeverity.warning,
            field: 'account',
          ),
        );
      }
    }

    final hasReceipt = draft.receipt != null && draft.receipt != 0;
    final hasExpense = draft.expense != null && draft.expense != 0;
    if (hasReceipt && hasExpense) {
      draft.issues.add(
        const ImportIssue(
          message: 'Enter either a receipt or an expense, not both.',
          severity: ImportIssueSeverity.error,
          field: 'amount',
        ),
      );
    } else if (!hasReceipt && !hasExpense) {
      draft.issues.add(
        const ImportIssue(
          message: 'Receipt or expense amount is required.',
          severity: ImportIssueSeverity.error,
          field: 'amount',
        ),
      );
    } else if ((draft.receipt ?? draft.expense ?? 0) <= 0) {
      draft.issues.add(
        const ImportIssue(
          message: 'Amount must be greater than zero.',
          severity: ImportIssueSeverity.error,
          field: 'amount',
        ),
      );
    }

    if (draft.hasFormulaWithoutValue) {
      draft.issues.add(
        const ImportIssue(
          message: 'A formula has no saved result. Check this row.',
          severity: ImportIssueSeverity.warning,
        ),
      );
    }

    if (mixedYears && draft.date != null) {
      draft.issues.add(
        const ImportIssue(
          message: 'This file contains entries from multiple years.',
          severity: ImportIssueSeverity.warning,
          field: 'date',
        ),
      );
    }

    final signature = signatureForDraft(draft);
    if (signature != null &&
        (seenSignatures.contains(signature) ||
            existingSignatures.contains(signature))) {
      draft.issues.add(
        const ImportIssue(
          message: 'This entry may be a duplicate and is skipped by default.',
          severity: ImportIssueSeverity.warning,
        ),
      );
      if (!draft.duplicateDefaultApplied) {
        draft.selected = false;
        draft.duplicateDefaultApplied = true;
      }
    }
    if (signature != null) seenSignatures.add(signature);

    if (draft.hasErrors) draft.selected = false;
  }

  static String? signatureForDraft(ImportEntryDraft draft) {
    if (draft.date == null ||
        draft.accountId == null ||
        draft.type == null ||
        draft.amount == null) {
      return null;
    }
    final date = draft.date!;
    return '${date.year.toString().padLeft(4, '0')}-'
        '${date.month.toString().padLeft(2, '0')}-'
        '${date.day.toString().padLeft(2, '0')}|'
        '${draft.accountId}|${draft.type}|${draft.amount!.toStringAsFixed(2)}|'
        '${normalizeImportText(draft.description)}';
  }

  static String signatureForExisting(Map<String, dynamic> row) {
    final date = DateTime.parse(row['date'] as String);
    final amount = (row['amount'] as num).toDouble();
    return '${date.year.toString().padLeft(4, '0')}-'
        '${date.month.toString().padLeft(2, '0')}-'
        '${date.day.toString().padLeft(2, '0')}|'
        '${row['account_id']}|${row['type']}|${amount.toStringAsFixed(2)}|'
        '${normalizeImportText((row['description'] as String?) ?? '')}';
  }

  static Object? _cell(List<Object?> row, int? index) {
    if (index == null || index < 0 || index >= row.length) return null;
    return row[index];
  }

  static String _plainText(Object? value) {
    if (value == null || value is SpreadsheetFormulaWithoutValue) return '';
    return '$value'.trim();
  }

  static bool _isBlankRow(List<Object?> row) => row.every((cell) {
    return cell == null || '$cell'.trim().isEmpty;
  });
}
