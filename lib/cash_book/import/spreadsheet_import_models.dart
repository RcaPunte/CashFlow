import 'package:cashledger/account/model/account_model.dart';

enum ImportIssueSeverity { warning, error }

class ImportIssue {
  const ImportIssue({
    required this.message,
    required this.severity,
    this.field,
  });

  final String message;
  final ImportIssueSeverity severity;
  final String? field;
}

class SpreadsheetFormulaWithoutValue {
  const SpreadsheetFormulaWithoutValue(this.formula);

  final String formula;
}

class SpreadsheetTable {
  const SpreadsheetTable({required this.name, required this.rows});

  final String name;
  final List<List<Object?>> rows;

  bool get isEmpty => rows.every(
    (row) => row.every((cell) => cell == null || '$cell'.trim().isEmpty),
  );
}

class ImportColumnMapping {
  const ImportColumnMapping({
    required this.headerRow,
    this.date,
    this.description,
    this.account,
    this.receipt,
    this.expense,
    this.type,
    this.amount,
  });

  final int headerRow;
  final int? date;
  final int? description;
  final int? account;
  final int? receipt;
  final int? expense;
  final int? type;
  final int? amount;

  bool get isComplete {
    final hasSplitAmounts = receipt != null || expense != null;
    final hasTypedAmount = type != null && amount != null;
    return date != null &&
        account != null &&
        (hasSplitAmounts || hasTypedAmount);
  }

  ImportColumnMapping copyWith({
    int? headerRow,
    int? date,
    int? description,
    int? account,
    int? receipt,
    int? expense,
    int? type,
    int? amount,
    bool clearDescription = false,
    bool clearReceipt = false,
    bool clearExpense = false,
    bool clearType = false,
    bool clearAmount = false,
  }) {
    return ImportColumnMapping(
      headerRow: headerRow ?? this.headerRow,
      date: date ?? this.date,
      description: clearDescription ? null : description ?? this.description,
      account: account ?? this.account,
      receipt: clearReceipt ? null : receipt ?? this.receipt,
      expense: clearExpense ? null : expense ?? this.expense,
      type: clearType ? null : type ?? this.type,
      amount: clearAmount ? null : amount ?? this.amount,
    );
  }
}

class ImportEntryDraft {
  ImportEntryDraft({
    required this.sourceSheet,
    required this.sourceRow,
    required this.accountName,
    this.date,
    this.description = '',
    this.accountId,
    this.receipt,
    this.expense,
    this.selected = true,
    this.hasFormulaWithoutValue = false,
  });

  final String sourceSheet;
  final int sourceRow;
  DateTime? date;
  String description;
  String accountName;
  String? accountId;
  double? receipt;
  double? expense;
  bool selected;
  bool hasFormulaWithoutValue;
  bool duplicateDefaultApplied = false;
  final List<ImportIssue> issues = [];

  bool get hasErrors =>
      issues.any((issue) => issue.severity == ImportIssueSeverity.error);

  bool get hasWarnings =>
      issues.any((issue) => issue.severity == ImportIssueSeverity.warning);

  String? get type {
    if (receipt != null && receipt! > 0 && (expense == null || expense == 0)) {
      return 'debit';
    }
    if (expense != null && expense! > 0 && (receipt == null || receipt == 0)) {
      return 'credit';
    }
    return null;
  }

  double? get amount => type == 'debit'
      ? receipt
      : type == 'credit'
      ? expense
      : null;

  String? get accountDisplayName =>
      accountName.trim().isEmpty ? null : accountName;

  Map<String, dynamic> toPayload(String userId) {
    final normalizedDate = date!;
    return {
      'user_id': userId,
      'date': DateTime(
        normalizedDate.year,
        normalizedDate.month,
        normalizedDate.day,
      ).toIso8601String(),
      'amount': amount,
      'type': type,
      'description': description.trim(),
      'account_id': accountId,
    };
  }
}

class SpreadsheetImportResult {
  const SpreadsheetImportResult({
    required this.imported,
    required this.failedRows,
  });

  final int imported;
  final Map<ImportEntryDraft, String> failedRows;
}

String normalizeImportText(String value) =>
    value.trim().toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '');

AccountModel? accountById(List<AccountModel> accounts, String? id) {
  if (id == null) return null;
  for (final account in accounts) {
    if (account.id == id) return account;
  }
  return null;
}
