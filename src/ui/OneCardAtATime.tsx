import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { trn, tr } from '../i18n';
import { usePalette, type as t, space } from './theme';

/**
 * Home's cards one at a time, the first in order that has something to say, so the month's answer stays on top.
 * "{n} more" shows the others. Each card decides for itself whether to show, so they're all rendered and measured:
 * one that renders nothing has no height.
 */
export function OneCardAtATime({ children }: { children: React.ReactNode }) {
  const p = usePalette();
  const cards = React.Children.toArray(children).filter(Boolean);
  const [heights, setHeights] = useState<Record<number, number>>({});
  const [all, setAll] = useState(false);
  const shown = cards.map((_, i) => i).filter((i) => (heights[i] ?? 0) > 0);
  const first = shown[0];
  const more = shown.length - 1;
  return (
    <View>
      {cards.map((card, i) => {
        const visible = all ? shown.includes(i) : i === first;
        return (
          <View
            key={i}
            style={visible ? undefined : styles.hidden}
            accessibilityElementsHidden={!visible}
            importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
            pointerEvents={visible ? 'auto' : 'none'}
          >
            <View
              onLayout={(e) => {
                const h = Math.round(e.nativeEvent.layout.height);
                setHeights((x) => (x[i] === h ? x : { ...x, [i]: h }));
              }}
            >
              {card}
            </View>
          </View>
        );
      })}
      {more > 0 && (
        <Pressable onPress={() => setAll((x) => !x)} hitSlop={8} accessibilityRole="button" style={styles.more}>
          <Text style={[t.caption, { color: p.accent, fontWeight: '600' }]}>
            {all ? tr('Show fewer') : trn(more, '{n} more to see', '{n} more to see')}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  // Laid out at full size but out of the flow and unseen, so it can still be measured.
  hidden: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0 },
  more: { alignSelf: 'center', minHeight: 44, justifyContent: 'center', paddingHorizontal: space.lg },
});
