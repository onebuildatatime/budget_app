/** A new expense to fill in, from a Siri or Shortcuts link: budgetbuddy://add?amount=12.5&note=Coffee */
/** A new expense with some fields filled in: from Siri or a link, or started inside a category. */
export type ExpenseDraft = { amount: string; note: string; categoryId?: string; subcategory?: string };

export function parseAddLink(url: string): ExpenseDraft | null {
  const match = url.match(/^budgetbuddy:\/\/add\/?(?:\?(.*))?$/i);
  if (!match) return null;
  const params = new Map((match[1] ?? '').split('&').filter(Boolean).map((pair) => {
    const [key, value = ''] = pair.split('=');
    try { return [key, decodeURIComponent(value.replace(/\+/g, ' '))] as const; } catch { return [key, ''] as const; }
  }));
  const amount = Number(params.get('amount'));
  return {
    amount: Number.isFinite(amount) && amount > 0 ? String(Math.round(amount * 100) / 100) : '',
    note: (params.get('note') ?? '').trim().slice(0, 200),
  };
}
