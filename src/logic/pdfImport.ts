/** A word from a PDF page: [page, left x, middle y measured from the top, right x, text]. */
export type PdfWord = [page: number, x: number, y: number, maxX: number, text: string];

const DATE = /^\d{1,2}[\/-]\d{1,2}[\/-]\d{4}$/;
const NUMBER = /^-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const LINE_TOLERANCE = 2.5;

type Line = PdfWord[];

function toLines(words: PdfWord[]): Line[] {
  const sorted = [...words].sort((a, b) => a[0] - b[0] || a[2] - b[2] || a[1] - b[1]);
  const lines: Line[] = [];
  for (const word of sorted) {
    const line = lines.at(-1);
    if (line && line[0][0] === word[0] && Math.abs(line[0][2] - word[2]) <= LINE_TOLERANCE) line.push(word);
    else lines.push([word]);
  }
  return lines.map((line) => line.sort((a, b) => a[1] - b[1]));
}

const text = (words: PdfWord[]) => words.map((w) => w[4]).join(' ');
const isNoise = (line: Line) => /^Generated from\b/i.test(text(line)) || /^From \d{1,2}\/\d{1,2}\/\d{4}$/.test(text(line));

function mode(values: number[]): number | null {
  const counts = new Map<number, number>();
  for (const v of values) counts.set(Math.round(v), (counts.get(Math.round(v)) ?? 0) + 1);
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
  return best ? best[0] : null;
}

/**
 * Rebuilds a budget worksheet exported as PDF (title, Incomes table, Expenditures table) into the same
 * rows its CSV export has, so both go through one parser. Returns null when the PDF isn't such a worksheet.
 */
export function pdfWorksheetRows(words: PdfWord[]): string[][] | null {
  // iSaveMoney stamps a faint "iSaveMoneyGo" watermark across each page.
  // The stamp is huge, so it's read in pieces ("iSav", "eMo", "Go", "ney"): a piece of it with letters far wider than
  // the text's is the stamp, never a word of the budget.
  const stamp = (w: PdfWord) => w[4] === 'iSaveMoneyGo' || ('isavemoneygo'.includes(w[4].toLowerCase()) && (w[3] - w[1]) / Math.max(1, w[4].length) > 12);
  const lines = toLines(words.filter((w) => !stamp(w))).filter((line) => !isNoise(line));
  const find = (from: number, test: (line: Line) => boolean) => {
    for (let i = from; i < lines.length; i++) if (test(lines[i])) return i;
    return -1;
  };
  const has = (line: Line, word: string) => line.some((w) => w[4].toLowerCase() === word);
  const incomeHeader = find(0, (l) => has(l, 'date') && has(l, 'goal'));
  const expenseHeader = find(incomeHeader + 1, (l) => has(l, 'date') && has(l, 'budget') && has(l, 'remaining'));
  if (incomeHeader < 1 || expenseHeader < 0) return null;

  const incomeEnd = find(incomeHeader + 1, (l) => /^expenditures$/i.test(text(l)));
  const incomeNumberX = lines[incomeHeader].find((w) => w[4].toLowerCase() === 'goal')![1] - 2;
  const dateX = lines[expenseHeader].find((w) => w[4].toLowerCase() === 'date')![1];
  const expenseNumberX = lines[expenseHeader].find((w) => w[4].toLowerCase() === 'budget')![1] - 2;
  // Side notes beyond the last column (e.g. "total 31.80") aren't part of the table.
  const tableEnd = Math.max(...lines[expenseHeader].map((w) => w[3])) + 30;
  const expenseLines = lines.slice(expenseHeader + 1).map((l) => l.filter((w) => w[1] < tableEnd)).filter((l) => l.length > 0);

  // Text columns aren't labelled: the name column starts where text follows a date or where a
  // category row starts, the detail column where text starts after a wide gap.
  const nameStarts: number[] = [];
  const afterGap: number[] = [];
  for (const line of expenseLines) {
    line.forEach((w, i) => {
      if (w[1] >= expenseNumberX) return;
      if (i > 0 && DATE.test(line[i - 1][4])) nameStarts.push(w[1]);
      else if (i === 0 && w[1] > dateX + 10 && line.some((n) => n[1] >= expenseNumberX && NUMBER.test(n[4]))) nameStarts.push(w[1]);
      // Only payment rows: a category's name can have wide gaps of its own ("Spent by others - to repay").
      else if (i > 0 && w[1] - line[i - 1][3] > 8 && DATE.test(line[0][4])) afterGap.push(w[1]);
    });
  }
  const nameX = (mode(nameStarts) ?? expenseNumberX) - 2;
  const detailX = (mode(afterGap.filter((x) => x > nameX + 10)) ?? expenseNumberX) - 2;

  const rows: string[][] = [[text(lines[0])]];
  for (let i = 1; i < incomeHeader; i++) rows.push([text(lines[i])]);
  rows.push(['Date', '', '', 'Goal', 'Actual Income', 'Remaining']);

  const amounts = (line: Line, numberX: number) =>
    line.filter((w) => w[1] >= numberX && NUMBER.test(w[4])).map((w) => w[4].replace(/,/g, ''));

  // Wrapped cell text sits on the lines below its row; append it to the row above.
  let last: string[] | null = null;
  const append = (row: string[], column: number, words: PdfWord[]) => {
    if (words.length) row[column] = [row[column], text(words)].filter(Boolean).join(' ');
  };
  for (const line of lines.slice(incomeHeader + 1, incomeEnd > incomeHeader ? incomeEnd : expenseHeader)) {
    const numbers = amounts(line, incomeNumberX);
    const words = line.filter((w) => w[1] < incomeNumberX);
    if (!numbers.length) {
      if (last) append(last, last[0] && DATE.test(last[0]) ? 1 : 0, words);
      continue;
    }
    const dated = words.length > 0 && DATE.test(words[0][4]);
    last = dated ? [words[0][4], text(words.slice(1)), '', ...numbers] : [text(words), '', '', ...numbers];
    rows.push(last);
  }

  rows.push(['Date', '', '', 'Budget Spent', 'Actual Budget', 'Remaining']);
  last = null;
  for (const line of expenseLines) {
    const numbers = amounts(line, expenseNumberX);
    const words = line.filter((w) => w[1] < expenseNumberX);
    const date = words.filter((w) => w[1] < nameX);
    const name = words.filter((w) => w[1] >= nameX && w[1] < detailX);
    const detail = words.filter((w) => w[1] >= detailX);
    // Category rows have no date: their name can spill past the detail column, so keep reading order.
    const parts = last && !last[0] ? [date, [...name, ...detail], []] : [date, name, detail];
    if (!numbers.length) {
      if (last) parts.forEach((part, column) => append(last!, column, part));
      continue;
    }
    if (/^total$/i.test(text(date))) {
      // Everything after the total (savings summary) isn't part of the plan.
      rows.push(['Total Expenditure', '', '', ...numbers]);
      break;
    }
    last = date.length ? [text(date), text(name), text(detail), ...numbers] : ['', text([...name, ...detail]), '', ...numbers];
    rows.push(last);
  }
  return rows;
}
