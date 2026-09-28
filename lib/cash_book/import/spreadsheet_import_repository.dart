import 'package:cashledger/account/model/account_model.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_models.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_parser.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:supabase_flutter/supabase_flutter.dart';

final spreadsheetImportRepositoryProvider =
    Provider<SpreadsheetImportRepository>(
      (ref) => SpreadsheetImportRepository(Supabase.instance.client),
    );

class SpreadsheetImportRepository {
  const SpreadsheetImportRepository(this._client);

  final SupabaseClient _client;

  Future<List<AccountModel>> fetchAccounts() async {
    final response = await _client.from('accounts').select().order('name');
    return response.map(AccountModel.fromMap).toList();
  }

  Future<Set<String>> fetchExistingSignatures(
    DateTime firstDate,
    DateTime lastDate,
  ) async {
    final userId = _requireUserId();
    final start = DateTime(firstDate.year, firstDate.month, firstDate.day);
    final end = DateTime(
      lastDate.year,
      lastDate.month,
      lastDate.day,
    ).add(const Duration(days: 1));
    final response = await _client
        .from('entries')
        .select('date, amount, type, description, account_id')
        .eq('user_id', userId)
        .gte('date', start.toIso8601String())
        .lt('date', end.toIso8601String());
    return response
        .map((row) => SpreadsheetImportParser.signatureForExisting(row))
        .toSet();
  }

  Future<SpreadsheetImportResult> insertDrafts(
    List<ImportEntryDraft> drafts,
  ) async {
    final userId = _requireUserId();
    var imported = 0;
    final failures = <ImportEntryDraft, String>{};

    for (var offset = 0; offset < drafts.length; offset += 100) {
      final end = (offset + 100).clamp(0, drafts.length);
      final batch = drafts.sublist(offset, end);
      try {
        await _client
            .from('entries')
            .insert(batch.map((draft) => draft.toPayload(userId)).toList());
        imported += batch.length;
      } catch (error) {
        for (final draft in batch) {
          failures[draft] = error.toString();
        }
      }
    }

    return SpreadsheetImportResult(imported: imported, failedRows: failures);
  }

  String _requireUserId() {
    final userId = _client.auth.currentUser?.id;
    if (userId == null) {
      throw StateError('Sign in before importing spreadsheet entries.');
    }
    return userId;
  }
}
