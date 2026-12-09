import { type BankAccountKind, type CategoryBucket, type CurrencyCode, type LanguageCode } from './types';

export const categoryBucketOrder: CategoryBucket[] = ['needs', 'wants', 'savings'];
export const bankAccountKindOrder: BankAccountKind[] = ['spending', 'recurring', 'savings', 'investing'];
export const bankAccountKindMeta: Record<
  BankAccountKind,
  {
    label: string;
    description: string;
  }
> = {
  spending: {
    label: 'Spending',
    description: 'Day-to-day account for routine expenses and flexible spending.',
  },
  recurring: {
    label: 'Recurring',
    description: 'Main account used for rent, bills, subscriptions, and scheduled commitments.',
  },
  savings: {
    label: 'Savings',
    description: 'Savings or investing account used for transfers, pockets, and reserves.',
  },
  investing: {
    label: 'Investing',
    description: 'Brokerage or investment activity linked to this account.',
  },
};

export const categoryBucketMeta: Record<
  CategoryBucket,
  {
    label: string;
    description: string;
  }
> = {
  needs: {
    label: 'Needs',
    description: 'Rent, bills, groceries, transport, and other core spending.',
  },
  wants: {
    label: 'Wants',
    description: 'Lifestyle, subscriptions, dining, shopping, and flexible spend.',
  },
  savings: {
    label: 'Savings',
    description: 'Emergency fund, debt payoff, investing, and future goals.',
  },
};


export const LOCAL_STORAGE_KEY = 'budget-buddy:app-state:v2';
export const INCOME_CATEGORY_ID = '__income__';
export const UNCATEGORIZED_CATEGORY_ID = '__uncategorized__';
export const defaultCurrencyCode: CurrencyCode = 'USD';
export const defaultLanguageCode: LanguageCode = 'en';

export const currencyOptions: Array<{
  code: CurrencyCode;
  label: string;
  description: string;
  locale: string;
}> = [
  { code: 'USD', label: 'US Dollar', description: '$ USD', locale: 'en-US' },
  { code: 'EUR', label: 'Euro', description: 'EUR', locale: 'de-DE' },
  { code: 'GBP', label: 'British Pound', description: 'GBP', locale: 'en-GB' },
  { code: 'INR', label: 'Indian Rupee', description: 'INR', locale: 'en-IN' },
  { code: 'CAD', label: 'Canadian Dollar', description: 'CAD', locale: 'en-CA' },
  { code: 'AUD', label: 'Australian Dollar', description: 'AUD', locale: 'en-AU' },
  { code: 'JPY', label: 'Japanese Yen', description: 'JPY', locale: 'ja-JP' },
  { code: 'CHF', label: 'Swiss Franc', description: 'CHF', locale: 'de-CH' },
  { code: 'AED', label: 'UAE Dirham', description: 'AED', locale: 'ar-AE' },
  { code: 'ARS', label: 'Argentine Peso', description: 'ARS', locale: 'es-AR' },
  { code: 'BBD', label: 'Barbadian Dollar', description: 'BBD', locale: 'en-BB' },
  { code: 'BDT', label: 'Bangladeshi Taka', description: 'BDT', locale: 'bn-BD' },
  { code: 'BGN', label: 'Bulgarian Lev', description: 'BGN', locale: 'bg-BG' },
  { code: 'BHD', label: 'Bahraini Dinar', description: 'BHD', locale: 'ar-BH' },
  { code: 'BRL', label: 'Brazilian Real', description: 'BRL', locale: 'pt-BR' },
  { code: 'CLP', label: 'Chilean Peso', description: 'CLP', locale: 'es-CL' },
  { code: 'CNY', label: 'Chinese Yuan', description: 'CNY', locale: 'zh-CN' },
  { code: 'COP', label: 'Colombian Peso', description: 'COP', locale: 'es-CO' },
  { code: 'CZK', label: 'Czech Koruna', description: 'CZK', locale: 'cs-CZ' },
  { code: 'DKK', label: 'Danish Krone', description: 'DKK', locale: 'da-DK' },
  { code: 'DZD', label: 'Algerian Dinar', description: 'DZD', locale: 'ar-DZ' },
  { code: 'EGP', label: 'Egyptian Pound', description: 'EGP', locale: 'ar-EG' },
  { code: 'GHS', label: 'Ghanaian Cedi', description: 'GHS', locale: 'en-GH' },
  { code: 'HKD', label: 'Hong Kong Dollar', description: 'HKD', locale: 'zh-HK' },
  { code: 'HUF', label: 'Hungarian Forint', description: 'HUF', locale: 'hu-HU' },
  { code: 'IDR', label: 'Indonesian Rupiah', description: 'IDR', locale: 'id-ID' },
  { code: 'ILS', label: 'Israeli New Shekel', description: 'ILS', locale: 'he-IL' },
  { code: 'KES', label: 'Kenyan Shilling', description: 'KES', locale: 'en-KE' },
  { code: 'KRW', label: 'South Korean Won', description: 'KRW', locale: 'ko-KR' },
  { code: 'KWD', label: 'Kuwaiti Dinar', description: 'KWD', locale: 'ar-KW' },
  { code: 'LKR', label: 'Sri Lankan Rupee', description: 'LKR', locale: 'si-LK' },
  { code: 'MAD', label: 'Moroccan Dirham', description: 'MAD', locale: 'fr-MA' },
  { code: 'MXN', label: 'Mexican Peso', description: 'MXN', locale: 'es-MX' },
  { code: 'MYR', label: 'Malaysian Ringgit', description: 'MYR', locale: 'ms-MY' },
  { code: 'NGN', label: 'Nigerian Naira', description: 'NGN', locale: 'en-NG' },
  { code: 'NOK', label: 'Norwegian Krone', description: 'NOK', locale: 'nb-NO' },
  { code: 'NPR', label: 'Nepalese Rupee', description: 'NPR', locale: 'ne-NP' },
  { code: 'NZD', label: 'New Zealand Dollar', description: 'NZD', locale: 'en-NZ' },
  { code: 'OMR', label: 'Omani Rial', description: 'OMR', locale: 'ar-OM' },
  { code: 'PEN', label: 'Peruvian Sol', description: 'PEN', locale: 'es-PE' },
  { code: 'PHP', label: 'Philippine Peso', description: 'PHP', locale: 'en-PH' },
  { code: 'PKR', label: 'Pakistani Rupee', description: 'PKR', locale: 'ur-PK' },
  { code: 'PLN', label: 'Polish Zloty', description: 'PLN', locale: 'pl-PL' },
  { code: 'QAR', label: 'Qatari Riyal', description: 'QAR', locale: 'ar-QA' },
  { code: 'RON', label: 'Romanian Leu', description: 'RON', locale: 'ro-RO' },
  { code: 'SAR', label: 'Saudi Riyal', description: 'SAR', locale: 'ar-SA' },
  { code: 'SEK', label: 'Swedish Krona', description: 'SEK', locale: 'sv-SE' },
  { code: 'SGD', label: 'Singapore Dollar', description: 'SGD', locale: 'en-SG' },
  { code: 'THB', label: 'Thai Baht', description: 'THB', locale: 'th-TH' },
  { code: 'TRY', label: 'Turkish Lira', description: 'TRY', locale: 'tr-TR' },
  { code: 'TWD', label: 'New Taiwan Dollar', description: 'TWD', locale: 'zh-TW' },
  { code: 'UAH', label: 'Ukrainian Hryvnia', description: 'UAH', locale: 'uk-UA' },
  { code: 'VND', label: 'Vietnamese Dong', description: 'VND', locale: 'vi-VN' },
  { code: 'ZAR', label: 'South African Rand', description: 'ZAR', locale: 'en-ZA' },
];

export const languageOptions: Array<{ code: LanguageCode; label: string }> = [
  { code: 'en', label: 'English' },
  { code: 'ar', label: 'Arabic' },
  { code: 'bn', label: 'Bengali' },
  { code: 'da', label: 'Danish' },
  { code: 'es', label: 'Spanish' },
  { code: 'fi', label: 'Finnish' },
  { code: 'fr', label: 'French' },
  { code: 'de', label: 'German' },
  { code: 'he', label: 'Hebrew' },
  { code: 'hi', label: 'Hindi' },
  { code: 'id', label: 'Indonesian' },
  { code: 'it', label: 'Italian' },
  { code: 'ja', label: 'Japanese' },
  { code: 'ko', label: 'Korean' },
  { code: 'ms', label: 'Malay' },
  { code: 'nb', label: 'Norwegian' },
  { code: 'nl', label: 'Dutch' },
  { code: 'pl', label: 'Polish' },
  { code: 'pt', label: 'Portuguese' },
  { code: 'ro', label: 'Romanian' },
  { code: 'ru', label: 'Russian' },
  { code: 'sv', label: 'Swedish' },
  { code: 'th', label: 'Thai' },
  { code: 'tr', label: 'Turkish' },
  { code: 'uk', label: 'Ukrainian' },
  { code: 'ur', label: 'Urdu' },
  { code: 'vi', label: 'Vietnamese' },
  { code: 'zh', label: 'Chinese' },
];

export const currencyLocaleMap = Object.fromEntries(
  currencyOptions.map((option) => [option.code, option.locale]),
) as Record<CurrencyCode, string>;

export const languageLocaleMap: Record<string, string> = {
  ar: 'ar-SA',
  bn: 'bn-BD',
  da: 'da-DK',
  de: 'de-DE',
  en: 'en-US',
  es: 'es-ES',
  fi: 'fi-FI',
  fr: 'fr-FR',
  he: 'he-IL',
  hi: 'hi-IN',
  id: 'id-ID',
  it: 'it-IT',
  ja: 'ja-JP',
  ko: 'ko-KR',
  ms: 'ms-MY',
  nb: 'nb-NO',
  nl: 'nl-NL',
  pl: 'pl-PL',
  pt: 'pt-PT',
  ro: 'ro-RO',
  ru: 'ru-RU',
  sv: 'sv-SE',
  th: 'th-TH',
  tr: 'tr-TR',
  uk: 'uk-UA',
  ur: 'ur-PK',
  vi: 'vi-VN',
  zh: 'zh-CN',
};

export const featuredCurrencyCodes: CurrencyCode[] = [
  'USD',
  'EUR',
  'GBP',
  'INR',
  'CAD',
  'AUD',
  'JPY',
  'CHF',
  'CNY',
  'SGD',
];
