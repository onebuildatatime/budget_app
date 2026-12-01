import type { PersistStorage, StorageValue } from 'zustand/middleware';

/** The part of AsyncStorage this needs (an interface, so tests can pass an in-memory one). */
export type KeyValueStore = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
  multiGet: (keys: readonly string[]) => Promise<readonly (readonly [string, string | null])[]>;
  multiSet: (pairs: [string, string][]) => Promise<void>;
  multiRemove: (keys: readonly string[]) => Promise<void>;
};

type WithMonths = { months?: { id: string }[] };

/**
 * Saves each month under its own key and only rewrites the months that changed, so logging a payment writes
 * that month (a few KB) instead of every year of history. The main key keeps everything else and the list of
 * month ids. Reads the older single-key format too; the first save after an update splits it.
 */
export function splitStorage<S extends WithMonths>(store: KeyValueStore): PersistStorage<S> {
  // Month objects as last written, by id. Store updates replace a changed month's object, so the same object
  // means nothing changed.
  const written = new Map<string, unknown>();
  const monthKey = (name: string, id: string) => `${name}:month:${id}`;

  return {
    getItem: async (name) => {
      const raw = await store.getItem(name);
      if (!raw) return null;
      const value = JSON.parse(raw) as StorageValue<S> & { monthIds?: string[] };
      if (!value.monthIds) return value; // the older format, months included
      const pairs = await store.multiGet(value.monthIds.map((id) => monthKey(name, id)));
      const months = pairs.map(([, v]) => (v ? JSON.parse(v) : null)).filter((m): m is { id: string } => !!m);
      for (const m of months) written.set(m.id, m);
      const { monthIds: _ids, ...rest } = value;
      return { ...rest, state: { ...rest.state, months } } as StorageValue<S>;
    },

    setItem: async (name, value) => {
      const { months = [], ...rest } = value.state as S & WithMonths;
      const changed = months.filter((m) => written.get(m.id) !== m);
      if (changed.length) {
        await store.multiSet(changed.map((m) => [monthKey(name, m.id), JSON.stringify(m)]));
        for (const m of changed) written.set(m.id, m);
      }
      const ids = months.map((m) => m.id);
      // Months first, then the list that points to them, so a save cut short never loses a month.
      await store.setItem(name, JSON.stringify({ state: rest, version: value.version, monthIds: ids }));
      const keep = new Set(ids);
      const gone = [...written.keys()].filter((id) => !keep.has(id));
      if (gone.length) {
        for (const id of gone) written.delete(id);
        await store.multiRemove(gone.map((id) => monthKey(name, id)));
      }
    },

    removeItem: async (name) => {
      const ids = [...written.keys()];
      written.clear();
      await store.multiRemove(ids.map((id) => monthKey(name, id)));
      await store.removeItem(name);
    },
  };
}
