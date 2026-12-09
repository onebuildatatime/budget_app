import React, { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { getMonthLabel } from '../../budgetModel';
import type { ImportDiff, PaymentChange } from '../logic/importDiff';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';
import { Button } from './primitives';
import { usePalette, type as t, space } from './theme';

const SHOWN = 5;

/**
 * The last step of an import into a budget that already has data: what it adds, removes and moves, payment by
 * payment, before anything is written. Payments that look already there and ones that go are listed first.
 */
export function ImportReview({ diff, money, onConfirm, onBack, confirmLabel }: { diff: ImportDiff; money: (n: number) => string; onConfirm: () => void; onBack: () => void; confirmLabel: string }) {
  const p = usePalette();
  const months = new Set([...diff.payments.map((x) => x.monthId), ...diff.plans.map((x) => x.monthId)]);
  const several = months.size > 1;
  const date = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric' });
  const monthOf = (id: string) => (several ? ` · ${getMonthLabel(id, appLocale())}` : '');
  const amount = (x: PaymentChange) => (x.income ? `+${money(x.amount)}` : money(x.amount));

  const doubles = diff.payments.filter((x) => x.kind === 'added' && x.maybeDuplicate);
  const added = diff.payments.filter((x) => x.kind === 'added' && !x.maybeDuplicate);
  const removed = diff.payments.filter((x) => x.kind === 'removed');
  const moved = diff.payments.filter((x) => x.kind === 'moved');

  const summary = [
    added.length + doubles.length ? trn(added.length + doubles.length, '{n} new payment', '{n} new payments') : '',
    moved.length ? trn(moved.length, '{n} moved', '{n} moved') : '',
    removed.length ? trn(removed.length, '{n} removed', '{n} removed') : '',
    diff.plans.length ? trn(diff.plans.length, '{n} budget changed', '{n} budgets changed') : '',
    diff.newMonths.length ? trn(diff.newMonths.length, '{n} new month', '{n} new months') : '',
  ].filter(Boolean);

  return (
    <View style={{ gap: space.md }}>
      <Text style={[t.title, { color: p.text }]}>{tr('Check before importing')}</Text>
      <Text style={[t.body, { color: p.textSecondary }]}>{summary.length ? summary.join(' · ') : tr('Nothing in your budget changes.')}</Text>

      <Section title={tr('Look already there')} hint={tr('Same amount on the same day as a payment you have. They are added; remove them after if they are doubles.')} items={doubles} tone="warning">
        {(x) => <Row key={`d${x.monthId}${x.date}${x.label}${x.amount}`} title={`${x.label || x.category} · ${amount(x)}`} detail={`${x.category} · ${date(x.date)}${monthOf(x.monthId)}`} />}
      </Section>
      <Section title={tr('Removed')} hint={tr('In your budget but not in the file.')} items={removed} tone="warning">
        {(x) => <Row key={`r${x.monthId}${x.date}${x.label}${x.amount}${x.category}`} title={`${x.label || x.category} · ${amount(x)}`} detail={`${x.category} · ${date(x.date)}${monthOf(x.monthId)}`} />}
      </Section>
      <Section title={tr('Moved')} items={moved}>
        {(x) => <Row key={`m${x.monthId}${x.date}${x.label}${x.amount}${x.category}`} title={`${x.label || x.category} · ${amount(x)}`} detail={`${x.from} → ${x.category}${monthOf(x.monthId)}`} />}
      </Section>
      <Section title={tr('Budgets')} items={diff.plans}>
        {(x) => (
          <Row
            key={`b${x.monthId}${x.category}`}
            title={x.category}
            detail={`${x.from === null ? tr('New') : money(x.from)} → ${x.to === null ? tr('Removed') : money(x.to)}${monthOf(x.monthId)}`}
          />
        )}
      </Section>
      <Section title={tr('New payments')} items={added}>
        {(x) => <Row key={`a${x.monthId}${x.date}${x.label}${x.amount}${x.category}`} title={`${x.label || x.category} · ${amount(x)}`} detail={`${x.category} · ${date(x.date)}${monthOf(x.monthId)}`} />}
      </Section>
      {diff.newMonths.length > 0 && (
        <Text style={[t.caption, { color: p.textSecondary }]}>
          {tr('New months: {list}', { list: [...diff.newMonths].sort().map((id) => getMonthLabel(id, appLocale())).join(', ') })}
        </Text>
      )}
      <Text style={[t.caption, { color: p.textTertiary }]}>{tr('A backup is saved first, so you can go back from Menu › Backups.')}</Text>
      <Button label={confirmLabel} onPress={onConfirm} />
      <Button label={tr('Back')} variant="secondary" onPress={onBack} />
    </View>
  );
}

function Section<T>({ title, hint, items, tone, children }: { title: string; hint?: string; items: T[]; tone?: 'warning'; children: (item: T) => React.ReactNode }) {
  const p = usePalette();
  const [all, setAll] = useState(false);
  if (!items.length) return null;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={[t.bodyStrong, { color: tone === 'warning' ? p.warning : p.text }]}>{`${title} (${items.length})`}</Text>
      {hint && <Text style={[t.caption, { color: p.textSecondary }]}>{hint}</Text>}
      {(all ? items : items.slice(0, SHOWN)).map(children)}
      {items.length > SHOWN && (
        <Pressable onPress={() => setAll(!all)} hitSlop={8} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>{all ? tr('Show less') : tr('Show all {n}', { n: items.length })}</Text>
        </Pressable>
      )}
    </View>
  );
}

function Row({ title, detail }: { title: string; detail: string }) {
  const p = usePalette();
  return (
    <View style={{ paddingVertical: 2 }}>
      <Text style={[t.body, { color: p.text }]} numberOfLines={1}>{title}</Text>
      <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={1}>{detail}</Text>
    </View>
  );
}
