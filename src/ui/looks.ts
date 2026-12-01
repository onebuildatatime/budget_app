/** The app's looks: each one is a design with its own colours for light and dark mode. */
export type Palette = {
  bg: string;
  elevated: string;
  fill: string;
  text: string;
  textSecondary: string;
  textTertiary: string;
  hairline: string;
  accent: string;
  onAccent: string;
  positive: string;
  warning: string;
  negative: string;
  scrim: string;
  /** The main summary card on Home. */
  hero: string;
  heroBorder: string;
  onHero: string;
  onHeroMuted: string;
  /** The big number on the hero card. */
  heroAmount: string;
  heroPositive: string;
  heroNegative: string;
  heroTrack: string;
  /** A soft fill for how much is left on a tile, and its warning version for tiles running low. */
  tint: string;
  warningTint: string;
  onWarningTint: string;
  dark: boolean;
};

type Optional =
  | 'onAccent'
  | 'hero'
  | 'heroBorder'
  | 'onHero'
  | 'onHeroMuted'
  | 'heroAmount'
  | 'heroPositive'
  | 'heroNegative'
  | 'heroTrack'
  | 'tint'
  | 'warningTint'
  | 'onWarningTint';
type Colors = Omit<Palette, Optional | 'dark'> & Partial<Pick<Palette, Optional>>;

/** How Home is laid out in a look: its summary card and how categories are listed. */
export type HomeLayout = {
  hero: 'ring';
  /** Each category on its own card, or all in one grouped card. */
  separateCards: boolean;
  /** Amount left as plain text or a coloured pill. */
  amount: 'text' | 'pill';
  /** A marker on each bar for how far through the period today is. */
  paceMarker: boolean;
  /** Icons on a coloured tile, or plain. */
  tintedIcons: boolean;
};

/**
 * Font family names as built into the font files. Every weight is loaded, so iOS picks the face from the text's
 * fontWeight, the same as with the system font.
 */
type FontFamily = 'Inter' | 'Manrope' | 'Space Grotesk';

export type LookId = 'circle';

const darkScrim = 'rgba(0,0,0,0.6)';

/**
 * Each look is one of the app's designs, with all its colours for light and dark mode. A look with only a dark
 * set stays dark whatever the phone's setting.
 */
export const looks: Record<LookId, {
  name: string;
  detail: string;
  home: HomeLayout;
  /** Fonts for text, headings, and amounts and figures. */
  fonts: { text: FontFamily; headings: FontFamily; numbers: FontFamily };
  light?: Colors;
  dark: Colors;
}> = {
  circle: {
    name: 'Circle',
    detail: 'Cream by day, charcoal at night, with copper and sage.',
    home: { hero: 'ring', separateCards: true, amount: 'text', paceMarker: false, tintedIcons: false },
    fonts: { text: 'Manrope', headings: 'Manrope', numbers: 'Manrope' },
    light: {
      bg: '#F5EEE5',
      elevated: '#FCF8F2',
      fill: '#EAE3DA',
      text: '#1F2523',
      textSecondary: '#5E6661',
      textTertiary: '#6F7671',
      hairline: '#E0D8CD',
      positive: '#5B9466',
      warning: '#B97A0A',
      negative: '#C8432F',
      scrim: 'rgba(0,0,0,0.32)',
      accent: '#C86F35',
    },
    dark: {
      bg: '#121A1D',
      elevated: '#1A2428',
      fill: '#273236',
      text: '#F3EEE6',
      textSecondary: '#B5BBB7',
      textTertiary: '#959D99',
      hairline: '#2C373B',
      positive: '#8FC394',
      warning: '#E5A826',
      negative: '#F06464',
      scrim: darkScrim,
      accent: '#D98A4E',
    },
  },
};

export const lookOrder: LookId[] = ['circle'];

/** Dark text on light accents and white on dark ones, so button labels stay readable. */
function readableOn(color: string) {
  const hex = color.replace('#', '');
  const channels = [0, 2, 4]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
  return luminance > 0.179 ? '#151A17' : '#FFFFFF';
}

function withAlpha(hex: string, alpha: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

export function paletteFor(lookId: LookId, phoneDark: boolean): Palette {
  const look = looks[lookId] ?? looks.circle;
  const dark = phoneDark || !look.light;
  const colors = dark ? look.dark : look.light!;
  return {
    ...colors,
    onAccent: colors.onAccent ?? readableOn(colors.accent),
    hero: colors.hero ?? colors.elevated,
    heroBorder: colors.heroBorder ?? colors.hairline,
    onHero: colors.onHero ?? colors.text,
    onHeroMuted: colors.onHeroMuted ?? colors.textSecondary,
    heroAmount: colors.heroAmount ?? colors.text,
    heroPositive: colors.heroPositive ?? colors.positive,
    heroNegative: colors.heroNegative ?? colors.negative,
    heroTrack: colors.heroTrack ?? colors.fill,
    tint: colors.tint ?? withAlpha(colors.positive, 0.18),
    warningTint: colors.warningTint ?? withAlpha(colors.warning, 0.18),
    onWarningTint: colors.onWarningTint ?? colors.warning,
    dark,
  };
}

