import { useColorScheme, type TextStyle } from 'react-native';
import { useBudgetStore } from '../store/useBudgetStore';
import { looks, paletteFor, type LookId, type Palette } from './looks';

export { lookOrder, looks, paletteFor, type HomeLayout, type LookId, type Palette } from './looks';

/** Which tab bar and budget switcher the current look uses. */
export function useChrome() {
  const lookId = useBudgetStore((s) => s.settings.look);
  return (looks[lookId] ?? looks.circle).home.chrome;
}

export function usePalette(): Palette {
  const scheme = useColorScheme();
  const lookId = useBudgetStore((s) => s.settings.look);
  return paletteFor(lookId, scheme === 'dark');
}

export const type: Record<'display' | 'title' | 'body' | 'bodyStrong' | 'amount' | 'caption' | 'overline' | 'number' | 'numberMedium', TextStyle> = {
  display: { fontSize: 40, fontWeight: '600', letterSpacing: -1, fontVariant: ['tabular-nums'] },
  title: { fontSize: 22, fontWeight: '600', letterSpacing: -0.3 },
  body: { fontSize: 16, fontWeight: '400' },
  bodyStrong: { fontSize: 16, fontWeight: '600' },
  amount: { fontSize: 16, fontWeight: '500', fontVariant: ['tabular-nums'] },
  caption: { fontSize: 13, fontWeight: '400' },
  overline: { fontSize: 12, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase' },
  /** Big amounts and figures, in the look's number font. */
  number: { fontWeight: '700', fontVariant: ['tabular-nums'] },
  numberMedium: { fontWeight: '600', fontVariant: ['tabular-nums'] },
};

/**
 * Points the shared text styles at the look's fonts. Called from the app root when the look changes, before
 * anything renders, so every screen picks the fonts up on its next render.
 */
export function applyLookFonts(lookId: LookId) {
  const { text, headings, numbers } = (looks[lookId] ?? looks.circle).fonts;
  const faces: Record<keyof typeof type, string> = {
    display: numbers,
    title: headings,
    body: text,
    bodyStrong: text,
    amount: numbers,
    caption: text,
    overline: text,
    number: numbers,
    numberMedium: numbers,
  };
  // React freezes style objects once they have been rendered, so swap in new ones rather than editing them.
  for (const key of Object.keys(faces) as (keyof typeof type)[]) type[key] = { ...type[key], fontFamily: faces[key] };
}

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export function toneColor(p: Palette, ratio: number) {
  if (ratio > 1) return p.negative;
  if (ratio >= 0.85) return p.warning;
  return p.positive;
}
