import React, { useRef } from 'react';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View } from 'react-native';
import { Feather } from '@expo/vector-icons';
import { usePalette, type as t } from './theme';
import { triggerHaptic } from '../utils/haptics';
import { tr } from '../i18n';

const BUTTON = 88;

/**
 * Swipe a row left to show Delete; a long swipe deletes straight away. Vertical drags are left to the list, so
 * scrolling still works.
 */
export function SwipeToDelete({
  children,
  onDelete,
  radius = 0,
  background,
}: {
  children: React.ReactNode;
  onDelete: () => void;
  radius?: number;
  /** The row's own background, so the red underneath doesn't show through. Defaults to the screen's. */
  background?: string;
}) {
  const p = usePalette();
  const x = useRef(new Animated.Value(0)).current;
  const offset = useRef(0);
  const width = useRef(0);
  // The gesture handlers are made once, so they read the latest onDelete through a ref.
  const deleteRef = useRef(onDelete);
  deleteRef.current = onDelete;

  const settle = (to: number) => {
    offset.current = to;
    Animated.spring(x, { toValue: to, useNativeDriver: true, bounciness: 0, speed: 20 }).start();
  };
  const removing = useRef(false);
  const remove = () => {
    if (removing.current) return;
    removing.current = true;
    triggerHaptic('success');
    Animated.timing(x, { toValue: -width.current, duration: 160, useNativeDriver: true }).start(() => {
      x.setValue(0);
      offset.current = 0;
      removing.current = false;
      deleteRef.current();
    });
  };

  const pan = useRef(
    PanResponder.create({
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) > 12 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
      onPanResponderTerminationRequest: () => false,
      onPanResponderMove: (_, g) => x.setValue(Math.min(0, offset.current + g.dx)),
      onPanResponderRelease: (_, g) => {
        const end = offset.current + g.dx;
        if (end < -Math.max(width.current * 0.6, BUTTON * 2.2)) remove();
        else settle(end < -BUTTON / 2 ? -BUTTON : 0);
      },
      onPanResponderTerminate: () => settle(0),
    }),
  ).current;

  return (
    <View style={{ borderRadius: radius, overflow: 'hidden' }} onLayout={(e) => (width.current = e.nativeEvent.layout.width)}>
      <Pressable
        onPress={remove}
        accessibilityRole="button"
        accessibilityLabel={tr('Delete')}
        style={[StyleSheet.absoluteFill, styles.under, { backgroundColor: p.negative }]}
      >
        <View style={styles.button}>
          <Feather name="trash-2" size={18} color="#FFFFFF" />
          <Text style={[t.caption, { color: '#FFFFFF', fontWeight: '600' }]}>{tr('Delete')}</Text>
        </View>
      </Pressable>
      <Animated.View
        {...pan.panHandlers}
        style={{ transform: [{ translateX: x }], backgroundColor: background ?? p.bg }}
        accessibilityActions={[{ name: 'delete', label: tr('Delete') }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'delete' && deleteRef.current()}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  under: { alignItems: 'flex-end', justifyContent: 'center' },
  button: { width: BUTTON, alignItems: 'center', justifyContent: 'center', gap: 2 },
});
