import 'dart:convert';
import 'dart:typed_data';

import 'package:archive/archive.dart';
import 'package:cashledger/cash_book/import/spreadsheet_import_models.dart';
import 'package:csv/csv.dart';
import 'package:excel_plus/excel_plus.dart';
import 'package:xml/xml.dart';

class SpreadsheetReadException implements Exception {
  const SpreadsheetReadException(this.message);

  final String message;

  @override
  String toString() => message;
}

class SpreadsheetFileReader {
  static const supportedExtensions = <String>{
    'csv',
    'tsv',
    'xlsx',
    'xls',
    'ods',
  };

  Future<List<SpreadsheetTable>> read(String fileName, Uint8List bytes) async {
    final extension = fileName.split('.').last.toLowerCase();
    if (extension == 'numbers') {
      throw const SpreadsheetReadException(
        'Apple Numbers files are not supported directly. Export the file as XLSX or CSV first.',
      );
    }
    if (!supportedExtensions.contains(extension)) {
      throw const SpreadsheetReadException(
        'Choose a CSV, TSV, XLSX, XLS, or ODS spreadsheet.',
      );
    }
    if (bytes.isEmpty) {
      throw const SpreadsheetReadException('The selected file is empty.');
    }

    try {
      final tables = switch (extension) {
        'csv' => [_readDelimited(fileName, bytes, ',')],
        'tsv' => [_readDelimited(fileName, bytes, '\t')],
        'ods' => _readOds(bytes),
        _ => await _readExcel(bytes),
      };
      final nonEmpty = tables.where((table) => !table.isEmpty).toList();
      if (nonEmpty.isEmpty) {
        throw const SpreadsheetReadException('No spreadsheet rows were found.');
      }
      return nonEmpty;
    } on SpreadsheetReadException {
      rethrow;
    } catch (error) {
      final message = error.toString().toLowerCase();
      if (message.contains('password') ||
          message.contains('encrypt') ||
          message.contains('protected')) {
        throw const SpreadsheetReadException(
          'This spreadsheet is password-protected or encrypted and cannot be imported.',
        );
      }
      throw SpreadsheetReadException(
        'The spreadsheet could not be read: $error',
      );
    }
  }

  SpreadsheetTable _readDelimited(
    String fileName,
    Uint8List bytes,
    String delimiter,
  ) {
    var text = utf8.decode(bytes, allowMalformed: true);
    if (text.startsWith('\ufeff')) text = text.substring(1);
    final rows = const CsvToListConverter().convert(
      text,
      fieldDelimiter: delimiter,
      eol: text.contains('\r\n') ? '\r\n' : '\n',
      shouldParseNumbers: false,
    );
    return SpreadsheetTable(
      name: fileName.replaceFirst(RegExp(r'\.[^.]+$'), ''),
      rows: rows.map((row) => List<Object?>.from(row)).toList(),
    );
  }

  Future<List<SpreadsheetTable>> _readExcel(Uint8List bytes) async {
    final workbook = await Excel.decodeBytesAsync(bytes);
    return workbook.tables.entries.map((entry) {
      final rows = entry.value.rows.map((row) {
        return row.map<Object?>((cell) => _excelValue(cell?.value)).toList();
      }).toList();
      return SpreadsheetTable(name: entry.key, rows: rows);
    }).toList();
  }

  Object? _excelValue(CellValue? value) {
    return switch (value) {
      null => null,
      IntCellValue() => value.value,
      DoubleCellValue() => value.value,
      DateCellValue() => value.asDateTimeLocal(),
      DateTimeCellValue() => value.asDateTimeLocal(),
      TextCellValue() => value.toString(),
      BoolCellValue() => value.value,
      TimeCellValue() => value.toString(),
      FormulaCellValue() =>
        value.cachedValue ?? SpreadsheetFormulaWithoutValue(value.formula),
      CellErrorValue() => value.value,
    };
  }

  List<SpreadsheetTable> _readOds(Uint8List bytes) {
    final archive = ZipDecoder().decodeBytes(bytes);
    final manifest = archive.findFile('META-INF/manifest.xml')?.readBytes();
    if (manifest != null && utf8.decode(manifest).contains('encryption-data')) {
      throw const SpreadsheetReadException(
        'This spreadsheet is password-protected or encrypted and cannot be imported.',
      );
    }

    final content = archive.findFile('content.xml')?.readBytes();
    if (content == null) {
      throw const SpreadsheetReadException(
        'The ODS file has no readable content.',
      );
    }
    final document = XmlDocument.parse(utf8.decode(content));
    final tableElements = document.descendants.whereType<XmlElement>().where(
      (element) => element.name.local == 'table',
    );

    return tableElements.map((table) {
      final rows = <List<Object?>>[];
      final rowElements = table.descendants.whereType<XmlElement>().where(
        (element) => element.name.local == 'table-row',
      );
      for (final rowElement in rowElements) {
        final row = <Object?>[];
        final cells = rowElement.children.whereType<XmlElement>().where(
          (element) =>
              element.name.local == 'table-cell' ||
              element.name.local == 'covered-table-cell',
        );
        for (final cell in cells) {
          final value = _odsCellValue(cell);
          final repeat = _attributeInt(cell, 'number-columns-repeated');
          for (var index = 0; index < repeat.clamp(1, 1024); index++) {
            row.add(value);
          }
        }
        _trimTrailingEmpty(row);
        final repeatedRows = _attributeInt(rowElement, 'number-rows-repeated');
        for (var index = 0; index < repeatedRows.clamp(1, 10000); index++) {
          rows.add(List<Object?>.from(row));
        }
      }
      while (rows.isNotEmpty && rows.last.isEmpty) {
        rows.removeLast();
      }
      return SpreadsheetTable(
        name: _attribute(table, 'name') ?? 'Sheet ${rows.length + 1}',
        rows: rows,
      );
    }).toList();
  }

  Object? _odsCellValue(XmlElement cell) {
    final dateValue = _attribute(cell, 'date-value');
    if (dateValue != null) return DateTime.tryParse(dateValue) ?? dateValue;

    final type = _attribute(cell, 'value-type');
    final value = _attribute(cell, 'value');
    if (type == 'float' || type == 'currency' || type == 'percentage') {
      return value == null ? null : double.tryParse(value) ?? value;
    }
    if (type == 'boolean') return _attribute(cell, 'boolean-value') == 'true';

    final paragraphs = cell.descendants.whereType<XmlElement>().where(
      (element) => element.name.local == 'p',
    );
    final text = paragraphs
        .map((paragraph) => paragraph.innerText)
        .join('\n')
        .trim();
    return text.isEmpty ? null : text;
  }

  String? _attribute(XmlElement element, String localName) {
    for (final attribute in element.attributes) {
      if (attribute.name.local == localName) return attribute.value;
    }
    return null;
  }

  int _attributeInt(XmlElement element, String localName) {
    return int.tryParse(_attribute(element, localName) ?? '') ?? 1;
  }

  void _trimTrailingEmpty(List<Object?> row) {
    while (row.isNotEmpty &&
        (row.last == null || '${row.last}'.trim().isEmpty)) {
      row.removeLast();
    }
  }
}
