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

const { positionSize, convertLines, REGIME_LIMITS } = require('../.foundation-test-build/modules/hunter/risk.js');
test('position size: 200k, 1 %, S&P entry 7300 stop 7050 at $1/point', () => {
  const r = positionSize({ capital: 200000, riskPct: 1, entry: 7300, stop: 7050, valuePerPoint: 1, side: 'long', target: 7800 });
  assert.equal(r.error, '');
  assert.equal(r.riskMoney, 2000);
  assert.equal(r.lots, 8);
  assert.equal(r.nominal, 58400);
  assert.equal(r.rr, 2);
});
test('position size rejects a stop on the wrong side and absurd risk', () => {
  assert.match(positionSize({ capital: 200000, riskPct: 1, entry: 7300, stop: 7400, valuePerPoint: 1, side: 'long' }).error, /stop/);
  assert.match(positionSize({ capital: 200000, riskPct: 1, entry: 7300, stop: 7200, valuePerPoint: 1, side: 'short' }).error, /stop/);
  assert.match(positionSize({ capital: 200000, riskPct: 25, entry: 7300, stop: 7200, valuePerPoint: 1, side: 'long' }).error, /10 %/);
});
test('pasted level lists convert known symbols and flag the rest', () => {
  const out = convertLines('QQQ 600 call wall\nXYZ 10\n7.700\nSPX 7.700', { QQQ: { factor: 41.1, destination: 'US100.cash' }, SPX: { factor: 1, destination: 'US500.cash' } });
  assert.equal(out[0].value, 24660); assert.equal(out[0].label, 'call wall');
  assert.equal(out[1].value, null);
  assert.equal(out[2].symbol, null);
  assert.equal(out[3].value, null);
  assert.ok(REGIME_LIMITS['Boom desinflacionario'].risk > REGIME_LIMITS['Estanflación'].risk);
});
