import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { splitStorage } from './splitStorage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  type BudgetAppState,
  type MonthRecord,
  type BankAccount,
  type Goal,
  createId,
  createInitialBudgetState,
} from '../../budgetModel';
import {
  getBookMonths,
  loadBooks,
  removeBook,
  setBookMonths,
  switchBook,
  type BudgetBook,
  type BudgetKind,
  type Conversion,
  type TripDates,
} from '../logic/books';
import type { BackupData } from '../logic/backup';
import type { LanguageChoice } from '../i18n';
import type { LookId } from '../ui/looks';
import { setMonthStartDay } from '../logic/period';

export type { BudgetBook, BudgetKind, Conversion, TripDates };
export const getBudgetMonths = getBookMonths;

type NewBook = {
  name: string;
  currencyCode: string;
  months: MonthRecord[];
  kind: BudgetKind;
  trip?: TripDates;
  conversion?: Conversion;
  goalId?: string;
};

export type AppSettings = {
  lock: boolean;
  autoBackup: boolean;
  lastAutoBackup?: string;
  /** When any backup on this phone was last written (daily or before a change). */
  lastBackupAt?: number;
  /** When a backup last failed to save; shown in Menu until a later one succeeds. */
  lastBackupFailedAt?: number;
  language: LanguageChoice;
  /** Names put together in Insights' money map, so a year shows them as one block. */
  spendGroups: Record<string, string>;
  /** Categories pinned to the top of Home (by `categoryIdentity`), in the order they were pinned. */
  pinnedCategories: string[];
  /** A Sunday evening notification with what's left this month. */
  weeklySummary: boolean;
  /** Clean-ups the user undid (see logic/tidy), never made again. */
  tidySkip: string[];
  /** One-time repairs of older data already made (see ui/autoTidy), never made again. */
  repaired?: string[];
  /** The day a budget month starts (payday); 1 for calendar months. */
  monthStartDay: number;
  /** Group categories as needs, wants and savings (the editor, the category sheet, the year's split). Off: each
   *  budget's own categories, in their own order, as imported. */
  showBuckets?: boolean;
  /** Lines of a monthly budget you put in or took out of Trips, by line name (lower case); see logic/trips. */
  tripLines?: Record<string, boolean>;
  /** The look and feel picked in Appearance. Per device. */
  look: LookId;
  /** iCloud sync between this user's devices. Per device: never included in backups. */
  icloud: {
    enabled: boolean;
    /** When this device last pushed or pulled: local changes after this haven't been synced. */
    lastSyncAt?: number;
    /** exportedAt of the newest copy from another device that was applied or dismissed. */
    lastSeenRemote?: string;
  };
};

const defaultSettings: AppSettings = {
  lock: false,
  autoBackup: true,
  language: 'system',
  spendGroups: {},
  pinnedCategories: [],
  weeklySummary: false,
  tidySkip: [],
  monthStartDay: 1,
  look: 'circle',
  icloud: { enabled: false },
};

interface BudgetState extends BudgetAppState {
  budgets: BudgetBook[];
  activeBudgetId: string;
  /** False only on a brand-new install, until the first budget is set up. */
  onboarded: boolean;
  settings: AppSettings;
  /** Random id for this install, so iCloud sync can tell this device's copy from another's. */
  deviceId: string;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setMonths: (months: MonthRecord[]) => void;
  setAccounts: (accounts: BankAccount[]) => void;
  setGoals: (goals: Goal[]) => void;
  setActiveMonthId: (monthId: string) => void;
  updateState: (partial: Partial<BudgetAppState>) => void;
  switchBudget: (id: string) => void;
  createBudget: (book: NewBook) => void;
  updateBudget: (
    id: string,
    patch: { name: string; currencyCode: string; trip?: TripDates; conversion?: Conversion | null; goalId?: string | null },
  ) => void;
  deleteBudget: (id: string) => void;
  /** Replaces a budget's months, open or not. */
  setBudgetMonths: (id: string, months: MonthRecord[]) => void;
  /** Replaces the budgets with a single first budget (onboarding). Goals and accounts are kept unless `accounts` has some. */
  startWith: (book: NewBook, accounts: BankAccount[]) => void;
  restoreBackup: (data: BackupData) => void;
  markOnboarded: () => void;
}

const DEFAULT_BUDGET_ID = 'budget-main';

export const useBudgetStore = create<BudgetState>()(
  persist(
    (set, get) => {
      const initial = createInitialBudgetState();
      return {
        ...initial,
        budgets: [{ id: DEFAULT_BUDGET_ID, name: 'Personal', currencyCode: initial.preferences.currencyCode, months: [] }],
        activeBudgetId: DEFAULT_BUDGET_ID,
        onboarded: false,
        settings: defaultSettings,
        deviceId: createId('device'),
        updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),
        setMonths: (months) => set({ months, updatedAt: Date.now() }),
        setAccounts: (accounts) => set({ accounts, updatedAt: Date.now() }),
        setGoals: (goals) => set({ goals, updatedAt: Date.now() }),
        setActiveMonthId: (activeMonthId) => set({ activeMonthId, updatedAt: Date.now() }),
        updateState: (partial) => set({ ...partial, updatedAt: Date.now() }),

        switchBudget: (id) => {
          const next = switchBook(get(), id);
          if (next) set({ ...next, updatedAt: Date.now() });
        },

        createBudget: (book) => {
          const id = createId('budget');
          set((state) => ({ budgets: [...state.budgets, { id, ...book }] }));
          get().switchBudget(id);
        },

        updateBudget: (id, { name, currencyCode, trip, conversion, goalId }) =>
          set((state) => ({
            budgets: state.budgets.map((b) => {
              if (b.id !== id) return b;
              const next: BudgetBook = { ...b, name, currencyCode, ...(trip ? { trip } : {}) };
              if (conversion === null) delete next.conversion;
              else if (conversion) next.conversion = conversion;
              if (goalId === null) delete next.goalId;
              else if (goalId) next.goalId = goalId;
              return next;
            }),
            ...(id === state.activeBudgetId ? { preferences: { ...state.preferences, currencyCode } } : {}),
            updatedAt: Date.now(),
          })),

        setBudgetMonths: (id, months) => set((state) => ({ ...setBookMonths(state, id, months), updatedAt: Date.now() })),

        deleteBudget: (id) => {
          const state = get();
          const next = removeBook(state, id);
          if (next) set({ ...next, ...(state.budgets.length === 1 ? { onboarded: false } : {}), updatedAt: Date.now() });
        },

        startWith: (book, accounts) => {
          const id = createId('budget');
          set((state) => ({
            ...loadBooks([{ id, ...book }], id, state.preferences),
            accounts: accounts.length > 0 ? accounts : state.accounts,
            onboarded: true,
            updatedAt: Date.now(),
          }));
        },

        restoreBackup: (data) =>
          set({
            ...loadBooks(data.budgets, data.activeBudgetId, data.preferences),
            accounts: data.accounts,
            goals: data.goals,
            onboarded: true,
            updatedAt: Date.now(),
          }),

        markOnboarded: () => set({ onboarded: true }),
      };
    },
    {
      name: 'budget-buddy-storage',
      // Each month under its own key: a new payment rewrites one month, not years of history.
      storage: splitStorage<BudgetState>(AsyncStorage),
      // Settings added in later versions get their defaults instead of being dropped by the shallow merge.
      merge: (persisted, current) => {
        const saved = (persisted ?? {}) as Partial<BudgetState>;
        return {
          ...current,
          ...saved,
          settings: {
            ...defaultSettings,
            ...saved.settings,
            icloud: { ...defaultSettings.icloud, ...saved.settings?.icloud },
          },
        };
      },
    },
  ),
);

export const useActiveBook = () =>
  useBudgetStore((s) => s.budgets.find((b) => b.id === s.activeBudgetId) ?? s.budgets[0]);

// Budget periods follow the start day in the settings.
setMonthStartDay(useBudgetStore.getState().settings.monthStartDay);
useBudgetStore.subscribe((state) => setMonthStartDay(state.settings.monthStartDay));
