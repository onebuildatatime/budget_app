import { strFromU8, unzipSync } from 'fflate';
import { t } from '../i18n';

const decode = (s: string) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');

/** All <t> text inside a fragment: plain and rich-text runs. */
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join('');

const columnIndex = (ref: string) => [...ref.replace(/\d+$/, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Numbers keep at most 2 decimals, so float noise like 21.599999999 reads as 21.6. */
const numberText = (v: string) => {
  const n = Number(v);
  return Number.isFinite(n) && v.trim() !== '' ? String(Math.round(n * 100) / 100) : v;
};

/** Reads the first worksheet of an .xlsx file as rows of cell text. */
export function xlsxRows(bytes: Uint8Array): string[][] {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(bytes, { filter: (f) => (f.name.startsWith('xl/') && f.name.endsWith('.xml')) || f.name.endsWith('.rels') });
  } catch {
    throw new Error(t("This Excel file couldn't be read."));
  }
  const read = (name: string) => (files[name] ? strFromU8(files[name]) : '');
  const workbook = read('xl/workbook.xml');
  const firstSheet = workbook.match(/<sheet\b[^>]*\br:id="([^"]+)"/)?.[1];
  const target = firstSheet && read('xl/_rels/workbook.xml.rels').match(new RegExp(`<Relationship\\b[^>]*Id="${firstSheet}"[^>]*Target="([^"]+)"`))?.[1];
  const sheetPath = target ? (target.startsWith('/') ? target.slice(1) : `xl/${target}`) : 'xl/worksheets/sheet1.xml';
  const sheet = read(sheetPath);
  if (!sheet) throw new Error(t("This Excel file couldn't be read."));
  const shared = [...read('xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));

  const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const cells: string[] = [];
    for (const cell of row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const ref = cell[1].match(/\br="([A-Z]+\d+)"/)?.[1];
      const type = cell[1].match(/\bt="([^"]+)"/)?.[1];
      const body = cell[2] ?? '';
      const raw = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const value =
        type === 's' ? shared[Number(raw)] ?? ''
        : type === 'inlineStr' ? texts(body)
        : type === 'str' || type === 'b' || type === 'e' ? decode(raw ?? '')
        : numberText(decode(raw ?? ''));
      const index = ref ? columnIndex(ref) : cells.length;
      while (cells.length < index) cells.push('');
      cells[index] = value;
    }
    rows.push(cells);
  }
  return rows;
}
