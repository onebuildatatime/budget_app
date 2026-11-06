import { create } from 'zustand';

type ImportDestination = { budgetId: string; monthId: string };
type ImportNavigation = {
  destination: ImportDestination | null;
  showImport: (destination: ImportDestination) => void;
  clear: () => void;
};

/** One-shot navigation request; deliberately not persisted with the user's data. */
export const useImportNavigation = create<ImportNavigation>((set) => ({
  destination: null,
  showImport: (destination) => set({ destination }),
  clear: () => set({ destination: null }),
}));
