import test from 'node:test';
import assert from 'node:assert/strict';
import { withSkips } from '../src/logic/skips';

test('dismissals stay, except those about months over a year old', () => {
  const many = Array.from({ length: 800 }, (_, i) => `tx:txn-${i}`);
  const next = withSkips([...many, 'wrap:2025-10', 'ready:2026-12:over:#food', 'goal-link:g1'], ['import-next:2027-01', 'goal-link:g1'], '2026-12');
  assert.equal(next.length, 803, 'nothing dropped for being many; no doubles');
  assert.ok(next.includes('tx:txn-0'), 'the oldest choice is still there');
  assert.ok(!next.includes('wrap:2025-10'), 'a month over a year ago is let go');
  assert.ok(next.includes('ready:2026-12:over:#food') && next.includes('import-next:2027-01'));
});
