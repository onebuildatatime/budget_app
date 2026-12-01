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
  /** Chart colours for categories, in a fixed order, made from the look's own hues. */
  series: string[];
  /** Chart colour for everything past the named categories. */
  seriesOther: string;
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
type Colors = Omit<Palette, Optional | 'dark' | 'series' | 'seriesOther'> & Partial<Pick<Palette, Optional>>;

/** How Home is laid out in a look: its summary card and how categories are listed. */
export type HomeLayout = {
  hero: 'ring' | 'pace' | 'today' | 'ringStats' | 'split' | 'gauge';
  /** Each category on its own card, or all in one grouped card. */
  separateCards: boolean;
  /** Amount left as plain text or a coloured pill. */
  amount: 'text' | 'pill';
  /** A marker on each bar for how far through the period today is. */
  paceMarker: boolean;
  /** Icons on a coloured tile, or plain. */
  tintedIcons: boolean;
  /** The tab bar and budget switcher: the app's usual ones, or the Today design's white bar and square add button. */
  chrome: 'classic' | 'today';
};

/**
 * Font family names as built into the font files. Every weight is loaded, so iOS picks the face from the text's
 * fontWeight, the same as with the system font.
 */
type FontFamily = 'Inter' | 'Manrope' | 'Space Grotesk';

export type LookId = 'circle' | 'refined' | 'forest' | 'copper' | 'midnight' | 'evergreen';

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
    home: { hero: 'ring', separateCards: true, amount: 'text', paceMarker: false, tintedIcons: false, chrome: 'classic' },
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
  refined: {
    name: 'Refined',
    detail: 'Calm slate and sand, with an orange accent.',
    home: { hero: 'pace', separateCards: false, amount: 'text', paceMarker: true, tintedIcons: true, chrome: 'classic' },
    fonts: { text: 'Inter', headings: 'Inter', numbers: 'Inter' },
    light: {
      bg: '#F6F3EE',
      elevated: '#FFFCF8',
      fill: '#EAE5DC',
      text: '#222925',
      textSecondary: '#5C6660',
      textTertiary: '#6C756F',
      hairline: '#E0DBD2',
      positive: '#5E8F69',
      warning: '#B97A0A',
      negative: '#C23B3B',
      scrim: 'rgba(0,0,0,0.32)',
      accent: '#C8692E',
      onAccent: '#151A17',
    },
    dark: {
      bg: '#10191F',
      elevated: '#19232A',
      fill: '#2A353A',
      text: '#F5F0EA',
      textSecondary: '#AEB5B1',
      textTertiary: '#949E9B',
      hairline: '#2A363D',
      positive: '#9ABD9E',
      warning: '#E5A826',
      negative: '#F06464',
      scrim: darkScrim,
      accent: '#E08A4F',
      onAccent: '#151A17',
    },
  },
  copper: {
    name: 'Copper & Sage',
    detail: 'Warm dark brown with peach and sage.',
    home: { hero: 'ringStats', separateCards: false, amount: 'text', paceMarker: false, tintedIcons: true, chrome: 'classic' },
    fonts: { text: 'Manrope', headings: 'Manrope', numbers: 'Manrope' },
    dark: {
      bg: '#1C1915',
      elevated: '#26221D',
      fill: '#34302A',
      text: '#F3ECE2',
      textSecondary: '#BDB3A6',
      textTertiary: '#9A9083',
      hairline: '#3A352E',
      positive: '#9DBB8C',
      warning: '#E8A03E',
      negative: '#F07A64',
      scrim: darkScrim,
      accent: '#E9A06E',
    },
  },
  midnight: {
    name: 'Midnight Blue',
    detail: 'Deep navy with peach and sky blue.',
    home: { hero: 'split', separateCards: false, amount: 'pill', paceMarker: false, tintedIcons: true, chrome: 'classic' },
    fonts: { text: 'Manrope', headings: 'Manrope', numbers: 'Manrope' },
    dark: {
      bg: '#13243A',
      elevated: '#1B2F48',
      fill: '#26405C',
      text: '#F1F5FA',
      textSecondary: '#B7C6D8',
      textTertiary: '#93A6BC',
      hairline: '#2C4561',
      positive: '#9FD0EE',
      warning: '#F2B45A',
      negative: '#FF8A7A',
      scrim: darkScrim,
      accent: '#F4A37C',
    },
  },
  evergreen: {
    name: 'Evergreen',
    detail: 'Dark pine with golden yellow.',
    home: { hero: 'gauge', separateCards: true, amount: 'pill', paceMarker: false, tintedIcons: true, chrome: 'classic' },
    fonts: { text: 'Manrope', headings: 'Manrope', numbers: 'Manrope' },
    dark: {
      bg: '#172219',
      elevated: '#1F2D22',
      fill: '#2C3D2F',
      text: '#F4F1E4',
      textSecondary: '#C2C8B5',
      textTertiary: '#9CA592',
      hairline: '#33453A',
      positive: '#94C77E',
      warning: '#F2CB5E',
      negative: '#F08070',
      scrim: darkScrim,
      accent: '#F2D27A',
    },
  },
  forest: {
    name: 'Forest & Lime',
    detail: 'Deep green with a bright lime highlight.',
    home: { hero: 'today', separateCards: false, amount: 'text', paceMarker: false, tintedIcons: true, chrome: 'today' },
    fonts: { text: 'Inter', headings: 'Space Grotesk', numbers: 'Space Grotesk' },
    light: {
      bg: '#F3F4EE',
      elevated: '#FFFFFF',
      fill: '#EAECE3',
      text: '#13231C',
      textSecondary: '#56635C',
      textTertiary: '#68756E',
      hairline: '#E1E4D9',
      positive: '#4E8A3A',
      warning: '#B97A0A',
      negative: '#C23B3B',
      scrim: 'rgba(0,0,0,0.32)',
      accent: '#12392B',
      onAccent: '#D4F36A',
      hero: '#12392B',
      heroBorder: '#12392B',
      onHero: '#F3F4EE',
      onHeroMuted: '#B9CBBF',
      heroAmount: '#D4F36A',
      heroPositive: '#D4F36A',
      heroNegative: '#FFA494',
      heroTrack: 'rgba(243,244,238,0.18)',
      tint: '#E5F4C2',
      warningTint: '#FBE3BE',
      onWarningTint: '#8A4B00',
    },
    dark: {
      bg: '#0D1813',
      elevated: '#15241D',
      fill: '#22342B',
      text: '#F3F4EE',
      textSecondary: '#B9CBBF',
      textTertiary: '#93A79B',
      hairline: '#2A3D33',
      positive: '#A8D46A',
      warning: '#F2B45A',
      negative: '#F07B6B',
      scrim: darkScrim,
      accent: '#D4F36A',
      onAccent: '#12261B',
      hero: '#12392B',
      heroBorder: '#1F4A39',
      onHero: '#F3F4EE',
      onHeroMuted: '#C9D8CE',
      heroAmount: '#D4F36A',
      heroPositive: '#D4F36A',
      heroNegative: '#FFA494',
      heroTrack: 'rgba(243,244,238,0.18)',
      tint: 'rgba(212,243,106,0.16)',
      warningTint: 'rgba(242,180,90,0.2)',
      onWarningTint: '#F2B45A',
    },
  },
};

export const lookOrder: LookId[] = ['circle', 'refined', 'forest', 'copper', 'midnight', 'evergreen'];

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

/**
 * Chart colours per look, led by the look's own accent. Red and green are left out: in this app they mean over
 * budget and on track, so a category drawn in them would read as a verdict. Each set was checked for colour-blind
 * separation and contrast against the look's card colour (dataviz validate_palette, adjacent pairs).
 */
const chartColors: Record<LookId, { light?: string[]; dark: string[] }> = {
  circle: { light: ['#C86F35', '#6250d6', '#1baf7a', '#eda100', '#e87ba4', '#2a78d6'], dark: ['#D9782F', '#9085e9', '#199e70', '#c98500', '#d55181', '#3987e5'] },
  refined: { light: ['#2a78d6', '#C86F35', '#6250d6', '#1baf7a', '#eda100', '#e87ba4'], dark: ['#3987e5', '#D9782F', '#9085e9', '#199e70', '#c98500', '#d55181'] },
  copper: { dark: ['#C98042', '#3987e5', '#b38a00', '#199e70', '#9085e9', '#d55181'] },
  midnight: { dark: ['#D86F48', '#2895B5', '#c98500', '#199e70', '#9085e9', '#d55181'] },
  evergreen: { dark: ['#B58A10', '#9085e9', '#199e70', '#3987e5', '#D9782F', '#d55181'] },
  forest: { light: ['#4F8A1E', '#2a78d6', '#eb6834', '#6250d6', '#e87ba4', '#1baf7a'], dark: ['#76A022', '#3987e5', '#d55181', '#D9782F', '#9085e9', '#199e70'] },
};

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
    series: (dark ? chartColors[lookId]?.dark : chartColors[lookId]?.light) ?? chartColors.circle.dark,
    seriesOther: withAlpha(colors.textTertiary, 0.7),
    dark,
  };
}

