/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ema, yoyMonthly, weekly, roc, fmt } = require('../.foundation-test-build/modules/hunter/math.js');
const { computeReading } = require('../.foundation-test-build/modules/hunter/compute.js');
const { parseFred, parseCli, mergeRaw } = require('../.foundation-test-build/modules/hunter/fetch-raw.js');
const baseline = require('../src/modules/hunter/baseline.json');
const breadth = require('../src/modules/hunter/breadth.json');

test('EMA uses the TradingView formula (adjust=false)', () => {
  const e = ema([{ period: 'a', value: 10 }, { period: 'b', value: 20 }], 3);
  assert.equal(e[1].value, 15);
});

test('year-on-year never bridges a missing month (October 2025 had no CPI)', () => {
  const pts = [{ period: '2025-09-01', value: 100 }, { period: '2025-11-01', value: 101 }, { period: '2026-09-01', value: 104 }, { period: '2026-10-01', value: 105 }];
  const y = yoyMonthly(pts);
  assert.deepEqual(y.map(p => p.period), ['2026-09']);
  assert.ok(Math.abs(y[0].value - 4) < 1e-9);
});

test('weekly keeps the last close of each week and roc measures % change', () => {
  const w = weekly([{ period: '2026-11-23', value: 1 }, { period: '2026-11-27', value: 2 }, { period: '2026-11-30', value: 3 }]);
  assert.deepEqual(w.map(p => p.value), [2, 3]);
  assert.ok(Math.abs(roc([{ period: 'a', value: 100 }, { period: 'b', value: 90 }], 1)[0].value + 10) < 1e-9);
});

test('numbers use Spanish format with thousands separator', () => {
  assert.equal(fmt(7297.49, 0), '7.297');
  assert.equal(fmt(-0.5, 1, { sign: true, unit: ' %' }), '−0,5 %');
  assert.equal(fmt(null), '—');
});

test('parsers reject garbage', () => {
  assert.deepEqual(parseFred('<html>'), []);
  assert.deepEqual(parseCli('nope'), { G7: [], G20: [], USA: [] });
});

test('the backup snapshot produces a complete reading with seven families', () => {
  const r = computeReading(baseline, breadth, false);
  assert.equal(r.families.length, 7);
  assert.equal(r.verdict.red + r.verdict.mixed + r.verdict.green + r.verdict.neutral, 7);
  assert.ok(['Boom inflacionario', 'Boom desinflacionario', 'Estanflación', 'Recesión deflacionaria'].includes(r.regime.name));
  assert.equal(r.sentences.length, 3);
  for (const k of Object.keys(r.cards)) for (const c of r.cards[k]) { assert.ok(c.now && c.now !== 'NaN', `${c.id} sin valor`); assert.ok(c.info.length > 0); }
});

test('a missing live series falls back to the backup copy', () => {
  const fresh = { ...baseline, fred: { ...baseline.fred, PCEPI: [] } };
  assert.equal(mergeRaw(fresh, baseline).fred.PCEPI.length, baseline.fred.PCEPI.length);
});
