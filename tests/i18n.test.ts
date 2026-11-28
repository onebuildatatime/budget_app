import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { dictionaryFor, languages, setLanguage, t, tn, type Language } from '../src/i18n';
import { bankAccountKindMeta } from '../budgetModel';
import { buildTemplateCategories, buildTripCategories, monthlyTemplates, tripTemplates } from '../src/budgetTemplate';
import { decideSync, writeSnapshot } from '../src/logic/syncRules';
import { looks } from '../src/ui/looks';

const ROOT = join(__dirname, '..');
const STRING = String.raw`('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*")`;
const single = new RegExp(String.raw`\b(?:tr|t)\(\s*` + STRING, 'g');
const plural = new RegExp(String.raw`\b(?:trn|tn)\(\s*[^,]+?,\s*` + STRING + String.raw`\s*,\s*` + STRING, 'g');
const unquote = (s: string) => s.slice(1, -1).replace(new RegExp('\\\\' + s[0], 'g'), s[0]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'i18n' ? [] : sourceFiles(path);
    return /\.tsx?$/.test(name) ? [path] : [];
  });
}

/** Every English string passed to t()/tr()/tn()/trn() in the app, plus text translated through variables. */
function englishKeys(): Set<string> {
  const keys = new Set<string>();
  for (const file of [join(ROOT, 'AppNavigator.tsx'), ...sourceFiles(join(ROOT, 'src'))]) {
    const text = readFileSync(file, 'utf8');
    for (const m of text.matchAll(single)) keys.add(unquote(m[1]));
    for (const m of text.matchAll(plural)) {
      keys.add(unquote(m[1]));
      keys.add(unquote(m[2]));
    }
  }
  setLanguage('en');
  [...monthlyTemplates, ...tripTemplates].forEach((tpl) => keys.add(tpl.name).add(tpl.detail));
  monthlyTemplates.forEach((tpl) => keys.add(tpl.fact).add(tpl.goodFor));
  Object.values(looks).forEach((look) => keys.add(look.name).add(look.detail));
  for (const c of [
    ...monthlyTemplates.flatMap((tpl) => buildTemplateCategories(1000, tpl.id)),
    ...tripTemplates.flatMap((tpl) => buildTripCategories(1000, tpl.id)),
  ]) {
    keys.add(c.name);
    c.subcategories.forEach((s) => keys.add(s));
  }
  Object.values(bankAccountKindMeta).forEach((m) => keys.add(m.description));
  return keys;
}

const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
const others = languages.map((l) => l.code).filter((c): c is Exclude<Language, 'en'> => c !== 'en');

test('finds the app strings', () => {
  assert.ok(englishKeys().size > 300);
});

for (const code of others) {
  test(`${code}: every string is translated with the same placeholders`, () => {
    const dict = dictionaryFor(code);
    const missing: string[] = [];
    const broken: string[] = [];
    for (const key of englishKeys()) {
      const value = dict[key];
      if (value === undefined) missing.push(key);
      else if (placeholders(value).join() !== placeholders(key).join()) broken.push(`${key} -> ${value}`);
    }
    assert.deepEqual(missing, [], `missing in ${code}`);
    assert.deepEqual(broken, [], `placeholder mismatch in ${code}`);
  });

  test(`${code}: no unused translations`, () => {
    const keys = englishKeys();
    assert.deepEqual(Object.keys(dictionaryFor(code)).filter((k) => !keys.has(k)), []);
  });
}

test('t fills placeholders and falls back to English', () => {
  setLanguage('de');
  assert.equal(t('{spent} of {planned}', { spent: '5 €', planned: '10 €' }), '5 € von 10 €');
  assert.equal(t('Not a real key'), 'Not a real key');
  assert.equal(tn(1, '{n} day', '{n} days'), '1 Tag');
  assert.equal(tn(3, '{n} day', '{n} days'), '3 Tage');
  setLanguage('fr');
  assert.equal(tn(0, '{n} day', '{n} days'), '0 jour');
  setLanguage('en');
  assert.equal(tn(0, '{n} day', '{n} days'), '0 days');
  assert.equal(t('{name} is now over budget.', { name: 'Food' }), 'Food is now over budget.');
});

test('starter budgets are created in the chosen language', () => {
  setLanguage('es');
  assert.equal(buildTemplateCategories(1000)[0].name, 'Vivienda');
  assert.equal(buildTripCategories(1000).at(-1)?.name, 'Margen');
  setLanguage('en');
  assert.equal(buildTemplateCategories(1000)[0].name, 'Housing');
});

test('decideSync', () => {
  const base = { localDeviceId: 'a', remoteDeviceId: 'b', remoteExportedAt: '2026-10-29T10:00:00.000Z' };
  // Our own upload is never applied back.
  assert.equal(decideSync({ ...base, remoteDeviceId: 'a', localUpdatedAt: 5, lastSyncAt: 1 }), 'ignore');
  // Already applied or declined.
  assert.equal(decideSync({ ...base, lastSeenRemote: '2026-10-29T10:00:00.000Z', localUpdatedAt: 1, lastSyncAt: 9 }), 'ignore');
  // No local changes since the last sync: take the newer data.
  assert.equal(decideSync({ ...base, localUpdatedAt: 5, lastSyncAt: 5 }), 'apply');
  // Both changed: ask.
  assert.equal(decideSync({ ...base, localUpdatedAt: 6, lastSyncAt: 5 }), 'ask');
  // Never synced on this device but it has data: ask.
  assert.equal(decideSync({ ...base, localUpdatedAt: 6 }), 'ask');
});

test('an iCloud upload only marks the snapshot it wrote and never marks failed writes', async () => {
  let finish!: () => void;
  let watermark: number | undefined;
  const write = new Promise<void>((resolve) => { finish = resolve; });
  const syncing = writeSnapshot(100, () => write, (value) => { watermark = value; });
  const localChangeAfterUploadStarted = 200;
  assert.equal(watermark, undefined);
  finish();
  await syncing;
  assert.equal(watermark, 100);
  assert.ok(localChangeAfterUploadStarted > watermark!, 'later edits remain unsynced');
  await assert.rejects(writeSnapshot(300, async () => { throw new Error('write failed'); }, (value) => { watermark = value; }));
  assert.equal(watermark, 100);
});
