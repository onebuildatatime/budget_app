import { monthStory, yearStory } from '../../logic/story';
import { View, Text } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { type MonthRecord, getMonthLabel } from '../../../budgetModel';
import { appLocale } from '../../logic/locale';
import { type as t, type Palette } from '../../ui/theme';
import { tr, trn } from '../../i18n';
import { styles } from './styles';

/** The view's one-line answer, before any chart. */
export function Story({ text, p }: { text: string | null; p: Palette }) {
  if (!text) return null;
  return (
    <View style={styles.story}>
      <Feather name="message-circle" size={16} color={p.accent} style={{ marginTop: 3 }} />
      <Text style={[t.bodyStrong, { color: p.text, flex: 1 }]}>{text}</Text>
    </View>
  );
}

export function monthLine(s: ReturnType<typeof monthStory>, money: (n: number) => string, previous?: MonthRecord): string | null {
  if (s.planned <= 0) return null;
  const parts: string[] = [];
  // While the month is under way, Home already says what's left; only being over is worth repeating.
  if (s.daysLeft !== null) {
    if (s.left < 0) parts.push(tr('{amount} over budget', { amount: money(-s.left) }));
  } else {
    parts.push(s.left >= 0 ? tr('{amount} under budget', { amount: money(s.left) }) : tr('{amount} over budget', { amount: money(-s.left) }));
  }
  if (s.over.length === 1) parts.push(tr('{name} is {amount} over', { name: s.over[0].name, amount: money(s.over[0].by) }));
  else if (s.over.length > 1) parts.push(trn(s.over.length, '{n} category over', '{n} categories over'));
  if (s.vsLast !== null && previous) {
    const month = getMonthLabel(previous.id, appLocale()).split(' ')[0];
    parts.push(Math.abs(s.vsLast) < 25
      ? tr('on pace with {month}', { month })
      : s.vsLast < 0
        ? tr('{amount} less than {month} by now', { amount: money(-s.vsLast), month })
        : tr('{amount} more than {month} by now', { amount: money(s.vsLast), month }));
  }
  return parts.length ? parts.join(' · ') : null;
}

export function yearLine(s: ReturnType<typeof yearStory>, year: number, money: (n: number) => string): string | null {
  if (Math.abs(s.gap) < 1) return null;
  const head = s.gap > 0 ? tr('{amount} over budget in {year} so far', { amount: money(s.gap), year }) : tr('{amount} under budget in {year} so far', { amount: money(-s.gap), year });
  if (!s.drivers.length) return head;
  const names = s.drivers.map((d) => `${d.name} (${d.by > 0 ? '+' : '−'}${money(Math.abs(d.by))})`).join(tr(' and '));
  return `${head}, ${tr('mostly {names}', { names })}`;
}

export function Stat({ label, value, color, p }: { label: string; value: string; color?: string; p: Palette }) {
  return (
    <View style={{ flex: 1, gap: 2 }}>
      <Text style={[t.caption, { color: p.onHeroMuted }]} numberOfLines={1}>
        {label}
      </Text>
      <Text style={[t.number, { color: color ?? p.onHero, fontSize: 18 }]} numberOfLines={1} adjustsFontSizeToFit>
        {value}
      </Text>
    </View>
  );
}


export function Pattern({ icon, text, tone, p }: { icon: keyof typeof Feather.glyphMap; text: string; tone?: string; p: Palette }) {
  return (
    <View style={[styles.pattern, { backgroundColor: p.elevated, borderColor: p.hairline }]}>
      <Feather name={icon} size={16} color={tone ?? p.accent} />
      <Text style={[t.body, { color: p.text, flex: 1 }]}>{text}</Text>
    </View>
  );
}

