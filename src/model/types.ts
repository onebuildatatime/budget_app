export type ThemeId = 'citrus' | 'apricot' | 'clay' | 'sun' | 'ember';
export type AppThemeId = 'indigo' | 'emerald' | 'slate' | 'cobalt' | 'breeze' | 'garden' | 'coral' | 'lavender' | 'serenity' | 'sage' | 'warmclay' | 'twilight';
export type CurrencyCode = string;
export type LanguageCode = string;
export type BudgetTone = 'good' | 'warning' | 'alert';
export type MonthlyLimit = string;
export type CategoryBucket = 'needs' | 'wants' | 'savings';
export type TransactionKind = 'expense' | 'income';

export type AppTheme = {
  id: AppThemeId;
  name: string;
  description: string;
  background: string;
  orbPrimary: string;
  orbSecondary: string;
  orbTertiary: string;
  hero: string;
  heroShadow: string;
  heroChip: string;
  heroChipText: string;
  heroStatusGood: string;
  heroStatusAlert: string;
  heroStatusGoodText: string;
  heroStatusAlertText: string;
  heroText: string;
  heroMuted: string;
  heroPanel: string;
  heroPanelSoft: string;
  surface: string;
  surfaceSoft: string;
  surfaceTint: string;
  surfaceMuted: string;
  surfaceStrong: string;
  text: string;
  textMuted: string;
  textSoft: string;
  placeholder: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  accentBorder: string;
  progressTrack: string;
  progressGood: string;
  progressWarning: string;
  progressAlert: string;
  successSurface: string;
  successText: string;
  warningSurface: string;
  warningText: string;
  alertSurface: string;
  alertText: string;
  divider: string;
  shadow: string;
  switchOff: string;
  switchOn: string;
  switchThumbOn: string;
  switchThumbOff: string;
};

/**
 * The original fields of an imported record (yearly file columns, or a worksheet's file and row), kept so the
 * record can be traced back to its source and exported again without losing anything. Empty columns are left out.
 */
export type ImportRaw = Record<string, string>;

export type Category = {
  id: string;
  name: string;
  /** Stable identity across months (a yearly file's category_id), so a renamed category keeps its history. */
  key?: string;
  /** The imported category_budget row. */
  raw?: ImportRaw;
  /** The imported subcategory_budget rows, by subcategory name. */
  subRaw?: Record<string, ImportRaw>;
  planned: number;
  subcategories: string[];
  subcategoryBudgets?: Record<string, number>;
  goalId?: string;
  subcategoryGoals?: Record<string, string>;
  bucket: CategoryBucket;
  themeId: ThemeId;
  recurring: boolean;
  /** Your choice: money put aside (savings, a fund), not spent. Without it, its type or name decides. */
  saving?: boolean;
  /** Your choice: what others paid for you, to pay back. Without it, its name decides. */
  repay?: boolean;
};

export type BankAccountKind = 'spending' | 'recurring' | 'savings' | 'investing';

export type BankAccount = {
  id: string;
  name: string;
  kinds: BankAccountKind[];
  customKinds: string[];
  raw?: ImportRaw;
};

export type Transaction = {
  id: string;
  kind?: TransactionKind;
  categoryId: string;
  subcategory?: string;
  accountId?: string;
  amount: number;
  note: string;
  happenedAt: string;
  recurring: boolean;
  /** The imported record's ID, so importing the same file again doesn't add it twice. */
  importId?: string;
  /** The imported row: source file, location, original text and values, review status. */
  raw?: ImportRaw;
  /** Paid back on this day (YYYY-MM-DD): for what someone else paid for you. */
  repaidAt?: string;
};

export type Goal = {
  id: string;
  name: string;
  target: number;
  saved: number;
  themeId: ThemeId;
  /** When the goal should be reached, YYYY-MM-DD. */
  targetDate?: string;
  raw?: ImportRaw;
  /**
   * Payments made with the money saved in it (a sinking fund): they lower what's left in the goal and are not
   * part of any month's spending, since the months already paid into the goal.
   */
  spends?: FundSpend[];
};

export type FundSpend = { id: string; amount: number; note: string; /** YYYY-MM-DD */ date: string };

export type MonthRecord = {
  id: string;
  currencyCode: CurrencyCode;
  monthlyLimit: MonthlyLimit;
  categories: Category[];
  transactions: Transaction[];
  updatedAt: number;
  /** Planned ahead (Plan the year): repeating payments from the month before are added when it begins. */
  recurringPending?: boolean;
  /** The imported month row (period, title, source). */
  raw?: ImportRaw;
  /** Imported records the app keeps but doesn't use, such as source and annotation rows. */
  archive?: ImportRaw[];
};

export type AppPreferences = {
  appThemeId: AppThemeId;
  cloudBackupEnabled: boolean;
  currencyCode: CurrencyCode;
  languageCode: LanguageCode;
  recentCurrencyCodes: CurrencyCode[];
  recentLanguageCodes: LanguageCode[];
};

export type BudgetAppState = {
  version: 5;
  activeMonthId: string;
  months: MonthRecord[];
  accounts: BankAccount[];
  goals: Goal[];
  preferences: AppPreferences;
  updatedAt: number;
};

export type CategorySummary = {
  category: Category;
  spent: number;
  left: number;
  ratio: number;
  tone: BudgetTone;
  thisWeek: number;
  transactions: Transaction[];
};
