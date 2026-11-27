/**
 * Known bank exports, turned into plain Date/Amount/Category/Note/Currency columns so they import without
 * matching columns by hand. Values that can't be read are passed through unchanged, so the usual import
 * checks still report them with their line numbers.
 */
type Row = { date: string; amount: string; note: string; category?: string; currency?: string };
type Preset = {
  name: string;
  /** Lower-case header names that must all be present. */
  headers: string[];
  /** null skips the row (pending, reverted, moved between own pockets…). */
  row: (get: (header: string) => string) => Row | null;
};

const signed = (value: string, decimal: 'dot' | 'comma' = 'dot') => {
  const raw = value.trim().replace(/\s/g, '');
  const normal = decimal === 'comma' ? raw.replace(/\./g, '').replace(',', '.') : raw.replace(/,/g, '');
  return /^[+-]?\d+(?:\.\d+)?$/.test(normal) ? normal.replace(/^\+/, '') : value;
};
const minus = (a: string, b: string) => {
  const x = Number(a), y = Number(b || '0');
  return Number.isFinite(x) && Number.isFinite(y) ? String(Math.round((x - y) * 100) / 100) : a;
};
const dayFirst = (value: string) => value.trim().replace(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/, (_, d, m, y) => `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
const join = (...parts: string[]) => parts.map((p) => p.trim()).filter(Boolean).filter((p, i, all) => all.indexOf(p) === i).join(' · ');

const presets: Preset[] = [
  {
    name: 'Revolut',
    headers: ['type', 'started date', 'description', 'amount', 'fee', 'currency', 'state'],
    row: (get) => {
      if (get('state').toUpperCase() !== 'COMPLETED' || get('type').toUpperCase() === 'EXCHANGE') return null;
      return { date: (get('completed date') || get('started date')).slice(0, 10), amount: minus(signed(get('amount')), signed(get('fee'))), note: get('description'), currency: get('currency') };
    },
  },
  {
    name: 'N26',
    headers: ['booking date', 'partner name', 'amount (eur)'],
    row: (get) => ({ date: get('booking date'), amount: signed(get('amount (eur)')), note: join(get('partner name'), get('payment reference')), currency: 'EUR' }),
  },
  {
    name: 'N26',
    headers: ['date', 'payee', 'amount (eur)'],
    row: (get) => ({ date: get('date'), amount: signed(get('amount (eur)')), note: join(get('payee'), get('payment reference')), category: get('category'), currency: 'EUR' }),
  },
  {
    name: 'Wise',
    headers: ['transferwise id', 'date', 'amount', 'currency', 'description'],
    row: (get) => ({ date: dayFirst(get('date')), amount: signed(get('amount')), note: get('merchant') || get('description'), currency: get('currency') }),
  },
  {
    name: 'Monzo',
    headers: ['transaction id', 'date', 'name', 'category', 'amount', 'currency'],
    row: (get) => ({ date: dayFirst(get('date')), amount: signed(get('amount')), note: join(get('name'), get('notes and #tags')), category: get('category'), currency: get('currency') }),
  },
  {
    name: 'ING',
    headers: ['datum', 'naam / omschrijving', 'af bij', 'bedrag (eur)'],
    row: (get) => {
      const amount = signed(get('bedrag (eur)'), 'comma');
      const date = get('datum').replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
      return { date, amount: get('af bij').trim().toLowerCase() === 'af' && /^\d/.test(amount) ? `-${amount}` : amount, note: join(get('naam / omschrijving'), get('mededelingen')), currency: 'EUR' };
    },
  },
];

/** Rewrites a recognised bank export into standard columns; other tables are returned as they are. */
export function applyBankPreset<T extends { headers: string[]; rows: string[][]; rowNumbers?: number[] }>(table: T): T & { bank?: string } {
  const names = table.headers.map((h) => h.trim().toLowerCase());
  const preset = presets.find((p) => p.headers.every((h) => names.includes(h)));
  if (!preset) return table;
  const rows: string[][] = [];
  const rowNumbers: number[] = [];
  table.rows.forEach((r, i) => {
    const out = preset.row((header) => (r[names.indexOf(header)] ?? '').trim());
    if (!out) return;
    rows.push([out.date, out.amount, out.category ?? '', out.note, out.currency ?? '']);
    rowNumbers.push(table.rowNumbers?.[i] ?? i + 2);
  });
  return { ...table, headers: ['Date', 'Amount', 'Category', 'Note', 'Currency'], rows, rowNumbers, bank: preset.name };
}
