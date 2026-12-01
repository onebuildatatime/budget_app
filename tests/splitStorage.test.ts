import test from 'node:test';
import assert from 'node:assert/strict';
import { splitStorage, type KeyValueStore } from '../src/store/splitStorage';

function memory() {
  const data = new Map<string, string>();
  const writes: string[] = [];
  const store: KeyValueStore = {
    getItem: async (k) => data.get(k) ?? null,
    setItem: async (k, v) => { data.set(k, v); writes.push(k); },
    removeItem: async (k) => { data.delete(k); },
    multiGet: async (keys) => keys.map((k) => [k, data.get(k) ?? null] as const),
    multiSet: async (pairs) => { for (const [k, v] of pairs) { data.set(k, v); writes.push(k); } },
    multiRemove: async (keys) => { for (const k of keys) data.delete(k); },
  };
  return { data, writes, store };
}

type S = { months: { id: string; n: number }[]; other: string };

test('months are saved one by one, and only when they change', async () => {
  const { data, writes, store } = memory();
  // An install from before: everything under one key.
  data.set('app', JSON.stringify({ state: { months: [{ id: '2026-11', n: 1 }, { id: '2026-12', n: 2 }], other: 'x' }, version: 0 }));
  const storage = splitStorage<S>(store);
  const loaded = await storage.getItem('app');
  assert.deepEqual(loaded?.state.months.map((m) => m.id), ['2026-11', '2026-12']);

  const months = (loaded!.state as S).months;
  await storage.setItem('app', { state: { months, other: 'x' }, version: 0 });
  assert.deepEqual(writes.sort(), ['app', 'app:month:2026-11', 'app:month:2026-12'], 'the first save splits the old format');

  writes.length = 0;
  const changed = [months[0], { ...months[1], n: 3 }];
  await storage.setItem('app', { state: { months: changed, other: 'y' }, version: 0 });
  assert.deepEqual(writes.sort(), ['app', 'app:month:2026-12'], 'only the changed month is written');

  await storage.setItem('app', { state: { months: [changed[1]], other: 'y' }, version: 0 });
  assert.equal(data.has('app:month:2026-11'), false, 'a deleted month is removed');

  const again = await splitStorage<S>(store).getItem('app');
  assert.deepEqual(again?.state, { months: [{ id: '2026-12', n: 3 }], other: 'y' });
});
