import React from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, useColorScheme } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { useBudgetStore } from '../store/useBudgetStore';
import { lookOrder, looks, paletteFor, usePalette, type as t, space } from './theme';
import { tr } from '../i18n';

/** A row of small previews of each look; tapping one switches the whole app to it. */
export function LookPicker() {
  const p = usePalette();
  const phoneDark = useColorScheme() === 'dark';
  const current = useBudgetStore((s) => s.settings.look);
  const updateSettings = useBudgetStore((s) => s.updateSettings);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row} accessibilityRole="radiogroup">
      {lookOrder.map((id) => {
        const look = looks[id];
        const c = paletteFor(id, phoneDark);
        const selected = id === current;
        return (
          <Pressable
            key={id}
            onPress={() => updateSettings({ look: id })}
            accessibilityRole="radio"
            accessibilityState={{ checked: selected }}
            accessibilityLabel={`${tr(look.name)}. ${tr(look.detail)}`}
            style={styles.item}
          >
            <View style={[styles.preview, { backgroundColor: c.bg, borderColor: selected ? p.accent : p.hairline, borderWidth: selected ? 2 : 1 }]}>
              <View style={[styles.hero, { backgroundColor: c.hero, borderColor: c.heroBorder }]}>
                <View style={[styles.line, { width: '40%', backgroundColor: c.onHeroMuted, opacity: 0.6 }]} />
                <View style={[styles.amount, { backgroundColor: c.heroAmount }]} />
                <View style={[styles.track, { backgroundColor: c.heroTrack }]}>
                  <View style={[styles.fill, { width: '40%', backgroundColor: c.heroPositive }]} />
                </View>
              </View>
              {[0.6, 0.85].map((ratio, i) => (
                <View key={i} style={[styles.card, { backgroundColor: c.elevated, borderColor: c.hairline }]}>
                  <View style={[styles.line, { width: '55%', backgroundColor: c.text, opacity: 0.8 }]} />
                  <View style={[styles.track, { backgroundColor: c.fill }]}>
                    <View style={[styles.fill, { width: `${ratio * 100}%`, backgroundColor: i ? c.warning : c.positive }]} />
                  </View>
                </View>
              ))}
              <View style={[styles.button, { backgroundColor: c.accent }]}>
                <Feather name="plus" size={12} color={c.onAccent} />
              </View>
              {selected && (
                <View style={[styles.check, { backgroundColor: p.accent }]}>
                  <Feather name="check" size={12} color={p.onAccent} />
                </View>
              )}
            </View>
            <Text style={[t.bodyStrong, { color: p.text, marginTop: space.sm }]} numberOfLines={1}>
              {tr(look.name)}
            </Text>
            <Text style={[t.caption, { color: p.textSecondary }]} numberOfLines={2}>
              {look.light ? tr(look.detail) : `${tr(look.detail)} ${tr('Always dark.')}`}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: space.md, paddingHorizontal: space.xl, paddingVertical: space.sm },
  item: { width: 120 },
  preview: { height: 168, borderRadius: 18, padding: 8, gap: 6, overflow: 'hidden' },
  hero: { borderRadius: 10, borderWidth: 1, padding: 8, gap: 5 },
  card: { borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, padding: 7, gap: 5 },
  line: { height: 4, borderRadius: 2 },
  amount: { height: 12, width: '70%', borderRadius: 3 },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 2 },
  button: { position: 'absolute', bottom: 8, alignSelf: 'center', width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  check: { position: 'absolute', top: 6, right: 6, width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
