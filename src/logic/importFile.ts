import { Platform } from 'react-native';
import { File } from 'expo-file-system';
import * as DocumentPicker from 'expo-document-picker';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { parseCsv, tableFromRows, type CsvTable, type ImportedFile } from './csvImport';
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

/** Lets the user pick one or more files to import; null if they cancelled. A single unreadable file throws. */
export async function pickImportFiles(): Promise<ImportedFile[] | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['text/csv', 'text/comma-separated-values', 'text/plain', 'application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', '*/*'],
    copyToCacheDirectory: true,
    multiple: true,
  });
  if (result.canceled) return null;
  const read = async (asset: DocumentPicker.DocumentPickerAsset) => Platform.OS === 'web'
    ? readImportTable(asset.uri, asset.name, asset.file ?? (await (await fetch(asset.uri)).blob()))
    : readImportTable(asset.uri, asset.name);
  if (result.assets.length === 1) return [{ name: result.assets[0].name, table: await read(result.assets[0]) }];
  return Promise.all(result.assets.map(async (asset) => {
    try { return { name: asset.name, table: await read(asset) }; }
    catch (e) { return { name: asset.name, error: e instanceof Error ? e.message : t('Something went wrong.') }; }
  }));
}
