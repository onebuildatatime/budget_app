import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAFETY, backupDate, safetyBackupName } from '../src/logic/backupNames';

test('two safety backups in the same second get different names, newest sorting first', () => {
  const now = new Date(2026, 11, 9, 14, 5, 7);
  const taken = new Set<string>();
  const first = safetyBackupName('import', now, (n) => taken.has(n));
  taken.add(first);
  const second = safetyBackupName('import', now, (n) => taken.has(n));
  assert.equal(first, 'budget-buddy-before-import-2026-12-09-140507.json');
  assert.equal(second, 'budget-buddy-before-import-2026-12-09-140507-2.json');
  assert.ok(SAFETY.test(first) && SAFETY.test(second));
  assert.ok(backupDate(second).getTime() > backupDate(first).getTime());
});

test('older minute-named backups and iCloud ones are still recognised', () => {
  assert.equal(backupDate('budget-buddy-before-restore-2026-12-06-0930.json').getTime(), new Date(2026, 11, 6, 9, 30).getTime());
  assert.ok(SAFETY.test(safetyBackupName('sync', new Date(), () => false)));
});
