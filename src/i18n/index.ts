import { de } from './de';
import { es } from './es';
import { fr } from './fr';
import { pt } from './pt';
import { hi } from './hi';

export type Language = 'en' | 'de' | 'es' | 'fr' | 'pt' | 'hi';
export type LanguageChoice = Language | 'system';

/** Translations keyed by the English text. Missing entries fall back to English. */
export type Dictionary = Partial<Record<string, string>>;

export const languages: { code: Language; name: string }[] = [
  { code: 'en', name: 'English' },
  { code: 'de', name: 'Deutsch' },
  { code: 'es', name: 'Español' },
  { code: 'fr', name: 'Français' },
  { code: 'pt', name: 'Português' },
  { code: 'hi', name: 'हिन्दी' },
];

const dictionaries: Record<Exclude<Language, 'en'>, Dictionary> = { de, es, fr, pt, hi };

const detectLocale = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale || 'en-US';
  } catch {
    return 'en-US';
  }
};

/** The phone's own locale, e.g. "en-GB" or "de-DE". */
export const systemLocale = detectLocale();
const systemBase = systemLocale.split('-')[0].toLowerCase();
const systemRegion = systemLocale.split('-').slice(1).find((part) => /^[A-Za-z]{2}$/.test(part));

const isLanguage = (code: string): code is Language => languages.some((l) => l.code === code);
export const systemLanguage: Language = isLanguage(systemBase) ? systemBase : 'en';

let current: Language = systemLanguage;
let locale = systemLocale;

const localeFor = (language: Language) => {
  if (language === systemBase) return systemLocale;
  // Keep the phone's region (date order, separators) but use the chosen language's words.
  const tag = systemRegion ? `${language}-${systemRegion}` : language;
  try {
    new Intl.DateTimeFormat(tag);
    return tag;
  } catch {
    return language;
  }
};

/** Switches the interface language. Returns true when it changed. */
export function setLanguage(choice: LanguageChoice | undefined): boolean {
  const next = !choice || choice === 'system' ? systemLanguage : choice;
  if (next === current) return false;
  current = next;
  locale = localeFor(next);
  return true;
}

export const currentLanguage = () => current;

/** Locale tag for dates, month names and numbers, following the chosen language. */
export const appLocale = () => locale;

/**
 * Translates English text. Placeholders like {name} are filled from params:
 * t('{name} is over budget.', { name: 'Food' }).
 */
export function t(text: string, params?: Record<string, string | number>): string {
  const translated = current === 'en' ? text : (dictionaries[current][text] ?? text);
  if (!params) return translated;
  return translated.replace(/\{(\w+)\}/g, (match, key: string) => (key in params ? String(params[key]) : match));
}

/** Picks the singular or plural English text for n, then translates it. {n} is filled in. */
export function tn(n: number, one: string, other: string, params?: Record<string, string | number>): string {
  const singular = current === 'fr' || current === 'hi' || current === 'pt' ? Math.abs(n) < 2 : Math.abs(n) === 1;
  return t(singular ? one : other, { n, ...params });
}

export const dictionaryFor = (language: Exclude<Language, 'en'>) => dictionaries[language];

/** Short aliases for screens, where `t` is already the type scale. */
export { t as tr, tn as trn };
