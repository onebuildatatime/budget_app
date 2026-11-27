import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { parseCsv, tableFromRows, type CsvTable } from './csvImport';
import { pdfWorksheetRows, type PdfWord } from './pdfImport';
import { xlsxRows } from './xlsxImport';
import { t } from '../i18n';

// Local module (modules/pdf-text); iOS only.
const pdfText = Platform.OS === 'ios' ? requireOptionalNativeModule<{ words(uri: string): Promise<PdfWord[]> }>('PdfText') : null;

const nonEmpty = (rows: string[][]) => rows.filter((r) => r.some((c) => c.trim()));

/** Reads a CSV, Excel (.xlsx) or PDF export into an import table. */
export async function readImportTable(uri: string, name: string, file?: Blob): Promise<CsvTable> {
  const extension = name.toLowerCase().split('.').pop();
  if (extension === 'numbers') {
    throw new Error(t("Numbers files can't be opened directly. In Numbers, choose File › Export To › CSV, Excel or PDF, then import that file."));
  }
  if (extension === 'pdf') {
    if (!pdfText) throw new Error(t('PDF files can only be imported on iPhone and iPad.'));
    let words: PdfWord[];
    try {
      words = await pdfText.words(uri);
    } catch {
      throw new Error(t("This PDF couldn't be opened."));
    }
    const rows = pdfWorksheetRows(words);
    if (!rows) throw new Error(t("This PDF isn't a budget export this app can read. If it's a bank statement, export it from your bank as CSV instead."));
    return tableFromRows(nonEmpty(rows));
  }
  if (extension === 'xlsx') {
    const bytes = file ? new Uint8Array(await file.arrayBuffer()) : await new File(uri).bytes();
    return tableFromRows(nonEmpty(xlsxRows(bytes)));
  }
  return parseCsv(file ? await file.text() : await new File(uri).text());
}

/** Lets the user pick a file to import; null if they cancelled. */
export async function pickImportTable(): Promise<CsvTable | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '*/*'],
    copyToCacheDirectory: true,
  });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (Platform.OS === 'web') return readImportTable(asset.uri, asset.name, asset.file ?? (await (await fetch(asset.uri)).blob()));
  return readImportTable(asset.uri, asset.name);
}
