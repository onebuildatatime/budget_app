import React, { useMemo, useState, type ReactNode } from 'react';
import { View, Text, TextInput, Pressable, ScrollView, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import {
  createEmptyMonth,
  currency,
  currencyOptions,
  featuredCurrencyCodes,
  getDaysInMonth,
  getMonthLabel,
  type Category,
  type MonthRecord,
} from '../../budgetModel';
import {
  bucketShares,
  buildTemplateCategories,
  buildTripCategories,
  monthlyTemplates,
  tripTemplates,
  type MonthlyTemplateId,
  type TripTemplateId,
} from '../budgetTemplate';
import { copyMonth } from '../logic/rollover';
import { formatTripRange, tripLength } from '../logic/period';
import type { BudgetKind, Conversion, TripDates } from '../logic/books';
import { ConversionField, parseRate } from '../ui/ConversionField';
import { usePalette, type as t, space } from '../ui/theme';
import { Button, Chip } from '../ui/primitives';
import { DateRangePicker } from '../ui/DateRangePicker';
import { SummaryPanel, TemplateGrid, TogglePill, useTemplateColors, type TemplateOption } from '../ui/TemplateCards';
import { cleanAmountInput, toAmount } from './CategorySheet';
import { appLocale } from '../logic/locale';
import { tr, trn } from '../i18n';

export type WizardResult = {
  name: string;
  currencyCode: string;
  months: MonthRecord[];
  kind: BudgetKind;
  trip?: TripDates;
  conversion?: Conversion;
};

type Start = 'template' | 'copy' | 'empty';

export function guessCurrency(fallback = 'USD') {
  try {
    const locale = Intl.DateTimeFormat().resolvedOptions().locale;
    const region = locale.split('-').pop();
    return (
      currencyOptions.find((o) => o.locale === locale)?.code ??
      currencyOptions.find((o) => o.locale.split('-').pop() === region)?.code ??
      fallback
    );
  } catch {
    return fallback;
  }
}

export function BudgetWizard({
  monthId,
  defaultCurrency,
  defaultName = '',
  copySource,
  onCreate,
  onCancel,
}: {
  monthId: string;
  defaultCurrency: string;
  defaultName?: string;
  copySource?: { budgetName: string; month: MonthRecord };
  onCreate: (result: WizardResult) => void;
  onCancel?: () => void;
}) {
  const p = usePalette();
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<BudgetKind>('monthly');
  const [name, setName] = useState(defaultName);
  const [currencyCode, setCurrencyCode] = useState(defaultCurrency);
  const [amount, setAmount] = useState(copySource?.month.monthlyLimit ?? '');
  const [trip, setTrip] = useState<{ start: string | null; end: string | null }>({ start: null, end: null });
  const [start, setStart] = useState<Start>('template');
  const [tripTemplate, setTripTemplate] = useState<TripTemplateId>('city');
  const [monthlyTemplate, setMonthlyTemplate] = useState<MonthlyTemplateId>('balanced');
  // Categories the person marked or unmarked as fixed bills, by position.
  const [bills, setBills] = useState<Record<number, boolean>>({});
  const tc = useTemplateColors();
  const [convert, setConvert] = useState(false);
  const [rate, setRate] = useState('');

  const value = toAmount(amount);
  const tripDates: TripDates | null = trip.start && trip.end ? { start: trip.start, end: trip.end } : null;
  const currencies = featuredCurrencyCodes.includes(currencyCode)
    ? featuredCurrencyCodes
    : [currencyCode, ...featuredCurrencyCodes];

  const preview: Category[] = useMemo(() => {
    if (start === 'empty' || value <= 0) return [];
    if (kind === 'trip') return buildTripCategories(value, tripTemplate);
    if (start === 'copy' && copySource) return copySource.month.categories;
    return buildTemplateCategories(value, monthlyTemplate);
  }, [start, value, kind, copySource, tripTemplate, monthlyTemplate]);
  const categories = start === 'template' ? preview.map((c, i) => (i in bills ? { ...c, recurring: bills[i] } : c)) : preview;

  const templateOptions: TemplateOption[] =
    kind === 'trip'
      ? tripTemplates.map((tpl) => ({
          id: tpl.id,
          name: tr(tpl.name),
          detail: tr(tpl.detail),
          icon: tpl.icon,
          segments: tpl.items.map((item, i) => ({ share: item.share, color: tc.segments[i % tc.segments.length] })),
        }))
      : monthlyTemplates.map((tpl) => {
          const shares = bucketShares(tpl.items);
          return {
            id: tpl.id,
            name: tr(tpl.name),
            detail: tr(tpl.detail),
            icon: tpl.icon,
            segments: (['needs', 'wants', 'savings'] as const).map((b) => ({ share: shares[b], color: tc.buckets[b] })),
          };
        });
  const pickTemplate = (id: string) => {
    setStart('template');
    setBills({});
    if (kind === 'trip') setTripTemplate(id as TripTemplateId);
    else setMonthlyTemplate(id as MonthlyTemplateId);
  };
  const pct = (n: number) => `${Math.round(n * 100)}%`;
  const chosenShares = bucketShares(monthlyTemplates.find((tpl) => tpl.id === monthlyTemplate)!.items);

  const detailsValid =
    name.trim().length > 0 && value > 0 && (kind === 'monthly' || tripDates !== null);

  const create = () => {
    const recordMonthId = kind === 'trip' && tripDates ? tripDates.start.slice(0, 7) : monthId;
    let record: MonthRecord;
    if (kind === 'monthly' && start === 'copy' && copySource) {
      record = { ...copyMonth(copySource.month, recordMonthId, false), monthlyLimit: String(value), currencyCode };
    } else {
      record = createEmptyMonth(recordMonthId, String(value), currencyCode);
      if (start === 'template') {
        record.categories = categories;
      }
    }
    onCreate({
      name: name.trim(),
      currencyCode,
      months: [record],
      kind,
      ...(kind === 'trip' && tripDates ? { trip: tripDates } : {}),
      ...(kind === 'trip' && convert && currencyCode !== defaultCurrency && parseRate(rate) > 0
        ? { conversion: { currencyCode: defaultCurrency, rate: parseRate(rate) } }
        : {}),
    });
  };

  const summary = () => {
    if (kind === 'trip') {
      const days = tripDates ? tripLength(tripDates) : 1;
      return (
        <SummaryPanel
          label={tr('Spending money')}
          amount={currency(value / days, currencyCode)}
          suffix={tr('a day')}
          note={trn(days, '{amount} for {n} day.', '{amount} for {n} days.', { amount: currency(value, currencyCode) })}
        />
      );
    }
    const saving = categories.filter((c) => c.bucket === 'savings').reduce((sum, c) => sum + c.planned, 0);
    const fixed = categories.filter((c) => c.bucket !== 'savings' && c.recurring).reduce((sum, c) => sum + c.planned, 0);
    const flexible = Math.max(0, value - saving - fixed);
    return (
      <SummaryPanel
        label={tr('Day-to-day money')}
        amount={currency(flexible / getDaysInMonth(monthId), currencyCode)}
        suffix={tr('a day')}
        note={tr('Bills and saving come off first. {amount} is left for everything else.', { amount: currency(flexible, currencyCode) })}
        parts={[
          { label: tr('Bills'), value: currency(fixed, currencyCode), share: fixed, color: 'rgba(243,244,238,0.35)' },
          { label: tr('Day to day'), value: currency(flexible, currencyCode), share: flexible, color: tc.lime },
          { label: tr('Savings'), value: currency(saving, currencyCode), share: saving, color: tc.buckets.savings },
        ]}
      />
    );
  };

  const back = () => (step === 0 ? onCancel?.() : setStep(step - 1));

  const chooseKind = (k: BudgetKind) => {
    setKind(k);
    setStart('template');
    if (k === 'trip') {
      if (name === defaultName) setName('');
      setAmount('');
    } else {
      setAmount(copySource?.month.monthlyLimit ?? '');
    }
    setStep(1);
  };

  return (
    <View style={styles.root}>
      <View style={styles.header}>
        {step > 0 || onCancel ? (
          <Pressable onPress={back} hitSlop={12} accessibilityLabel={tr('Back')}>
            <Feather name="chevron-left" size={26} color={p.text} />
          </Pressable>
        ) : (
          <View style={{ width: 26 }} />
        )}
        <View style={styles.dots}>
          {[0, 1, 2].map((i) => (
            <View key={i} style={[styles.dot, { backgroundColor: i <= step ? p.accent : p.hairline }]} />
          ))}
        </View>
        <View style={{ width: 26 }} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {step === 0 && (
          <>
            <Text style={[t.title, { color: p.text, fontSize: 26 }]}>{tr('What are you budgeting?')}</Text>
            <Text style={[t.body, { color: p.textSecondary, marginTop: space.sm, marginBottom: space.xl }]}>
              {tr('You can add more budgets later and switch between them.')}
            </Text>
            <KindCard
              icon="calendar"
              title={tr('Monthly budget')}
              detail={tr('Plan each month: income, bills, everyday spending and saving.')}
              onPress={() => chooseKind('monthly')}
            />
            <KindCard
              icon="map"
              title={tr('Trip or event')}
              detail={tr('One total for a set of dates: a holiday, a wedding, a move.')}
              onPress={() => chooseKind('trip')}
            />
          </>
        )}

        {step === 1 && (
          <>
            <Text style={[t.title, { color: p.text, fontSize: 26 }]}>
              {kind === 'trip' ? tr('Trip details') : tr('The basics')}
            </Text>

            <Label>{tr('Name')}</Label>
            <TextInput
              value={name}
              onChangeText={setName}
              placeholder={kind === 'trip' ? tr('e.g. Japan 2027') : tr('e.g. Personal, Household')}
              placeholderTextColor={p.textTertiary}
              style={[t.body, styles.field, { color: p.text, backgroundColor: p.fill }]}
            />

            {kind === 'trip' && (
              <>
                <Label right={tripDates ? trn(tripLength(tripDates), '{n} day', '{n} days') : undefined}>
                  {tripDates ? formatTripRange(tripDates) : trip.start ? tr('Now pick the last day') : tr('Pick the first day')}
                </Label>
                <DateRangePicker start={trip.start} end={trip.end} onChange={(s, e) => setTrip({ start: s, end: e })} />
              </>
            )}

            <Label>{tr('Currency')}</Label>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
              {currencies.map((code) => (
                <Chip
                  key={code}
                  label={code}
                  selected={code === currencyCode}
                  onPress={() => setCurrencyCode(code)}
                />
              ))}
            </ScrollView>

            {kind === 'trip' && (
              <ConversionField
                tripCurrency={currencyCode}
                homeCurrency={defaultCurrency}
                enabled={convert}
                rate={rate}
                onChange={(on, r) => {
                  setConvert(on);
                  setRate(r);
                }}
              />
            )}

            <Label>{kind === 'trip' ? tr('Total budget for the trip') : tr('Monthly take-home income')}</Label>
            <TextInput
              value={amount}
              onChangeText={(v) => setAmount(cleanAmountInput(v))}
              placeholder="0"
              placeholderTextColor={p.textTertiary}
              keyboardType="decimal-pad"
              style={[t.amount, styles.field, { color: p.text, backgroundColor: p.fill, fontSize: 22 }]}
            />
            {kind === 'trip' && tripDates && value > 0 && (
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
                {tr('About {amount} a day', { amount: currency(value / tripLength(tripDates), currencyCode) })}
              </Text>
            )}
            {kind === 'monthly' && (
              <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
                {tr('What lands in your account each month after tax. Starts in {month}.', { month: getMonthLabel(monthId, appLocale()) })}
              </Text>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <Text style={[t.title, { color: p.text, fontSize: 26 }]}>{tr('How do you want to start?')}</Text>
            <View style={{ marginTop: space.lg }}>
              <TemplateGrid
                options={templateOptions}
                selected={start === 'template' ? (kind === 'trip' ? tripTemplate : monthlyTemplate) : null}
                onSelect={pickTemplate}
              />
              {kind === 'monthly' && start === 'template' && (
                <Text style={[t.caption, { color: p.textSecondary, marginTop: space.sm }]}>
                  {tr('Needs {needs} · Wants {wants} · Savings {savings}', {
                    needs: pct(chosenShares.needs),
                    wants: pct(chosenShares.wants),
                    savings: pct(chosenShares.savings),
                  })}
                </Text>
              )}
              <View style={{ marginTop: space.md }}>
                {kind === 'monthly' && copySource && (
                  <StartCard
                    selected={start === 'copy'}
                    onPress={() => setStart('copy')}
                    title={tr('Same categories as {name}', { name: copySource.budgetName })}
                    detail={trn(copySource.month.categories.length, '{n} category from {month}.', '{n} categories from {month}.', {
                      month: getMonthLabel(copySource.month.id, appLocale()),
                    })}
                  />
                )}
                <StartCard
                  selected={start === 'empty'}
                  onPress={() => setStart('empty')}
                  title={tr('Start empty')}
                  detail={tr('Add your own categories.')}
                />
              </View>
            </View>

            {start === 'template' && value > 0 && <View style={{ marginTop: space.lg }}>{summary()}</View>}

            {categories.length > 0 && (
              <>
                <Label right={kind === 'monthly' && start === 'template' ? tr('Tap Bill for fixed payments') : undefined}>
                  {tr("You'll start with")}
                </Label>
                <View style={[styles.preview, { borderColor: p.hairline, backgroundColor: p.elevated }]}>
                  {categories.map((c, i) => (
                    <View key={c.id} style={[styles.previewRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: p.hairline }]}>
                      <View style={[styles.swatch, { backgroundColor: kind === 'trip' ? tc.segments[i % tc.segments.length] : tc.buckets[c.bucket] }]} />
                      <View style={{ flex: 1 }}>
                        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>
                          {c.name}
                        </Text>
                        {start === 'template' && (
                          <Text style={[t.caption, { color: p.textSecondary }]}>
                            {kind === 'trip' ? pct(c.planned / value) : `${bucketLabel(c.bucket)} · ${pct(c.planned / value)}`}
                          </Text>
                        )}
                      </View>
                      <Text style={[t.amount, { color: p.text }]}>{currency(c.planned, currencyCode)}</Text>
                      {kind === 'monthly' && start === 'template' && c.bucket !== 'savings' && (
                        <TogglePill label={tr('Bill')} on={c.recurring} onPress={() => setBills({ ...bills, [i]: !c.recurring })} />
                      )}
                    </View>
                  ))}
                </View>
                <Text style={[t.caption, { color: p.textTertiary, marginTop: space.sm }]}>
                  {tr('You can rename, resize or delete any of these afterwards.')}
                </Text>
              </>
            )}
          </>
        )}
      </ScrollView>

      {step > 0 && (
        <View style={styles.footer}>
          {step === 1 ? (
            <Button label={tr('Continue')} onPress={() => setStep(2)} disabled={!detailsValid} />
          ) : (
            <Button label={kind === 'trip' ? tr('Create trip budget') : tr('Create budget')} onPress={create} />
          )}
        </View>
      )}
    </View>
  );
}

function bucketLabel(bucket: Category['bucket']) {
  return bucket === 'needs' ? tr('Needs') : bucket === 'wants' ? tr('Wants') : tr('Savings');
}

function Label({ children, right }: { children: ReactNode; right?: string }) {
  const p = usePalette();
  return (
    <View style={styles.labelRow}>
      <Text style={[t.overline, { color: p.textSecondary, flex: 1 }]}>{children}</Text>
      {right && <Text style={[t.caption, { color: p.textSecondary }]}>{right}</Text>}
    </View>
  );
}

function KindCard({
  icon,
  title,
  detail,
  onPress,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  detail: string;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, { borderColor: p.hairline, backgroundColor: pressed ? p.fill : 'transparent' }]}
    >
      <View style={[styles.cardIcon, { backgroundColor: p.fill }]}>
        <Feather name={icon} size={22} color={p.accent} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
        <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{detail}</Text>
      </View>
      <Feather name="chevron-right" size={20} color={p.textTertiary} />
    </Pressable>
  );
}

function StartCard({
  selected,
  onPress,
  title,
  detail,
}: {
  selected: boolean;
  onPress: () => void;
  title: string;
  detail: string;
}) {
  const p = usePalette();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      style={[styles.card, { borderColor: selected ? p.accent : p.hairline, backgroundColor: selected ? p.fill : 'transparent' }]}
    >
      <Feather name={selected ? 'check-circle' : 'circle'} size={20} color={selected ? p.accent : p.textTertiary} />
      <View style={{ flex: 1 }}>
        <Text style={[t.bodyStrong, { color: p.text }]}>{title}</Text>
        <Text style={[t.caption, { color: p.textSecondary, marginTop: 2 }]}>{detail}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flexShrink: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
  dots: { flexDirection: 'row', gap: 6 },
  dot: { width: 24, height: 4, borderRadius: 2 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { paddingHorizontal: space.xl, paddingTop: space.md, paddingBottom: space.lg },
  labelRow: { flexDirection: 'row', alignItems: 'center', marginTop: space.xl, marginBottom: space.sm },
  field: { borderRadius: 10, paddingHorizontal: space.md, paddingVertical: space.md },
  chips: { gap: space.sm },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: 14,
    borderWidth: 1,
    marginBottom: space.md,
  },
  cardIcon: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  preview: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  swatch: { width: 8, height: 28, borderRadius: 4 },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.md, paddingVertical: 10 },
  footer: { paddingHorizontal: space.xl, paddingTop: space.sm },
});
