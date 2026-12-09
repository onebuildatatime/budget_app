import React from 'react';
import { View, Text, Pressable, StyleSheet } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { currency, transactionLabel, type Transaction } from '../../budgetModel';
import { usePalette, type as t, space } from './theme';
import { appLocale } from '../logic/locale';
import { isRefund } from '../logic/refunds';
import { tr } from '../i18n';

export function TransactionRow({
  transaction,
  categoryName,
  currencyCode,
  showDate = true,
  withYear = false,
  onPress,
}: {
  transaction: Transaction;
  categoryName: string;
  currencyCode: string;
  showDate?: boolean;
  /** The date with its year, for payments listed across months. */
  withYear?: boolean;
  onPress?: () => void;
}) {
  const p = usePalette();
  const income = transaction.kind === 'income';
  const refund = isRefund(transaction);
  const back = income || refund;
  const note = transactionLabel(transaction);
  const title = note || (income ? tr('Income') : transaction.subcategory || categoryName);
  const date = new Date(transaction.happenedAt).toLocaleDateString(appLocale(), { month: 'short', day: 'numeric', ...(withYear ? { year: 'numeric' as const } : {}) });
  const context = income
    ? null
    : note
      ? [categoryName, transaction.subcategory].filter(Boolean).join(' › ')
      : transaction.subcategory
        ? categoryName
        : null;
  const subtitle = [refund ? tr('Refund') : null, context, showDate ? date : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={({ pressed }) => [styles.row, pressed && { backgroundColor: p.fill }]}
    >
      <View style={[styles.icon, { backgroundColor: p.fill }]}>
        <Feather
          name={back ? 'arrow-down-left' : 'arrow-up-right'}
          size={16}
          color={back ? p.positive : p.textSecondary}
        />
      </View>
      <View style={styles.body}>
        <Text style={[t.body, { color: p.text }]} numberOfLines={1}>
          {title}
        </Text>
        {(!!subtitle || transaction.recurring) && (
          <View style={styles.subtitle}>
            {transaction.recurring && <Feather name="repeat" size={12} color={p.textSecondary} />}
            <Text style={[t.caption, { color: p.textSecondary, flexShrink: 1 }]} numberOfLines={1}>
              {subtitle || tr('Monthly')}
            </Text>
          </View>
        )}
      </View>
      <Text style={[t.amount, { color: back ? p.positive : p.text }]}>
        {back ? '+' : '−'}
        {currency(Math.abs(transaction.amount), currencyCode)}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.xl,
    paddingVertical: space.md,
    gap: space.md,
  },
  icon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  subtitle: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 },
});
