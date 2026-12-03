import test from 'node:test';
import assert from 'node:assert/strict';
import { meter, debt, realYield } from '../lib/sovereignty.mjs';

test('ejemplo: S is the weakest link at 60% (D close behind at 63%)', () => {
  const m = meter({ expenses: 3000, assetFlow: 1800, reserves: 12000, largestShare: 0.8, keysMine: true });
  assert.equal(m.S, 0.6); assert.equal(m.R, 4);
  assert.equal(m.weakest, 'S'); assert.equal(Math.round(m.overall * 100), 60); assert.equal(Math.round(m.scores.D * 100), 63);
});
test('libre passes all four', () => {
  const m = meter({ expenses: 3000, assetFlow: 3600, reserves: 24000, largestShare: 0.4, keysMine: true });
  assert.equal(m.overall, 1);
});
test("someone else's keys: sovereignty 0", () => {
  const m = meter({ expenses: 3000, assetFlow: 1800, reserves: 12000, largestShare: 0.8, keysMine: false });
  assert.equal(m.overall, 0); assert.equal(m.weakest, 'K');
});
test('debt: tool vs trap', () => {
  const a = debt({ rate: 0.05, yieldRate: 0.07, leverage: 0.75 });
  assert.equal(Math.round(a.cf), 32500); assert.equal(a.coc.toFixed(3), '0.130');
  assert.equal(a.dscr.toFixed(2), '1.87'); assert.equal(a.state, 'tool');
  const b = debt({ rate: 0.10, yieldRate: 0.07, leverage: 0.75 });
  assert.equal(Math.round(b.cf), -5000); assert.equal(b.coc.toFixed(3), '-0.020');
  assert.equal(b.dscr.toFixed(2), '0.93'); assert.equal(b.state, 'trap');
  assert.equal(debt({ rate: 0.05, yieldRate: 0.07, leverage: 0 }).dscr, Infinity);
});
test('real yield', () => {
  assert.equal(realYield(0.04, 0.03).toFixed(4), '0.0097');
});
