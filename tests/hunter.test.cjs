/* eslint-disable @typescript-eslint/no-require-imports */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { ema, yoyMonthly, weekly, roc, fmt } = require('../.foundation-test-build/modules/hunter/math.js');
const { computeReading } = require('../.foundation-test-build/modules/hunter/compute.js');
const { parseFred, parseCli, mergeRaw, parseNasdaq, parseCboe, parseFredApi, extendWithEtf, fetchRaw, YAHOO_SERIES } = require('../.foundation-test-build/modules/hunter/fetch-raw.js');
const baseline = require('../src/modules/hunter/baseline.json');
const breadth = require('../src/modules/hunter/breadth.json');

test('EMA uses the TradingView formula (adjust=false)', () => {
  const e = ema([{ period: 'a', value: 10 }, { period: 'b', value: 20 }], 3);
  assert.equal(e[1].value, 15);
});

test('year-on-year: a missing base month (October 2025 had no CPI) is estimated from its neighbours, never shown as data', () => {
  const pts = [{ period: '2025-09-01', value: 100 }, { period: '2025-11-01', value: 101 }, { period: '2026-09-01', value: 104 }, { period: '2026-10-01', value: 105 }];
  const y = yoyMonthly(pts);
  assert.deepEqual(y.map(p => p.period), ['2026-09', '2026-10']);
  assert.ok(Math.abs(y[0].value - 4) < 1e-9);
  assert.ok(Math.abs(y[1].value - (105 / Math.sqrt(100 * 101) - 1) * 100) < 1e-9);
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
  assert.ok(['Boom inflacionario', 'Boom desinflacionario', 'Estanflación', 'Crisis deflacionaria'].includes(r.regime.name));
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

test('Nasdaq, CBOE and the FRED API are parsed into dated points', () => {
  const nas = JSON.stringify({ data: { tradesTable: { rows: [{ date: '11/30/2026', close: '$120.29' }, { date: '11/28/2026', close: '1,119.50' }, { date: 'x', close: '$1' }] } } });
  assert.deepEqual(parseNasdaq(nas), [{ period: '2026-11-28', value: 1119.5 }, { period: '2026-11-30', value: 120.29 }]);
  assert.deepEqual(parseCboe('DATE,OPEN,HIGH,LOW,CLOSE\n01/02/1990,1,1,1,17.24\n11/30/2026,16,17,15,16.35', '2025-01-01'), [{ period: '2026-11-30', value: 16.35 }]);
  assert.deepEqual(parseFredApi(JSON.stringify({ observations: [{ date: '2026-11-27', value: '3.51' }, { date: '2026-11-28', value: '.' }] })), [{ period: '2026-11-27', value: 3.51 }]);
});

test('an index without fresh data is extended with its ETF from the last common day', () => {
  const idx = [{ period: '2026-11-26', value: 6800 }, { period: '2026-11-27', value: 6850 }];
  const etf = [{ period: '2026-11-27', value: 685 }, { period: '2026-11-30', value: 690 }];
  const out = extendWithEtf(idx, etf);
  assert.equal(out.length, 3);
  assert.equal(out[2].period, '2026-11-30');
  assert.ok(Math.abs(out[2].value - 6900) < 1e-9);
});

test('from a server where FRED hangs and Yahoo answers 429, prices still arrive via Nasdaq/CBOE', async () => {
  const real = global.fetch;
  const ok = body => ({ ok: true, status: 200, text: async () => body });
  global.fetch = async (url, opts) => {
    const u = String(url);
    if (u.includes('fred.stlouisfed.org')) return new Promise((_, rej) => opts.signal.addEventListener('abort', () => rej(new Error('timeout'))));
    if (u.includes('yahoo.com')) return { ok: false, status: 429, text: async () => 'Too Many Requests' };
    if (u.includes('api.nasdaq.com')) return ok(JSON.stringify({ data: { tradesTable: { rows: [{ date: '11/30/2026', close: '$100.00' }, { date: '11/27/2026', close: '$99.00' }] } } }));
    if (u.includes('cboe.com')) return ok('DATE,OPEN,HIGH,LOW,CLOSE\n11/30/2026,16,17,15,16.35');
    if (u.includes('oecd.org')) return ok('REF_AREA,TIME_PERIOD,OBS_VALUE\nG7,2026-10,100.4');
    return { ok: false, status: 404, text: async () => '' };
  };
  const keepAlive = setInterval(() => {}, 1000); // AbortSignal.timeout no mantiene vivo el proceso
  try {
    const t = Date.now();
    const r = await fetchRaw(new Date('2026-12-01T09:00:00Z'), baseline, '');
    assert.ok(Date.now() - t < 9000, 'no espera a FRED más de lo necesario');
    assert.equal(r.fredOk, 0);
    assert.equal(r.yahooOk, 0);
    assert.equal(r.altOk, 18); // 15 ETF + NDX + SOX + VIX
    assert.equal(r.raw.yahoo['^VIX'].at(-1).value, 16.35);
    assert.equal(r.raw.yahoo['^GSPC'].at(-1).period, '2026-11-30'); // S&P prolongado con SPY
    assert.ok(r.raw.yahoo['^GSPC'].length > 100);
    assert.ok(YAHOO_SERIES.every(s => s in r.raw.yahoo));
    assert.ok(r.cliOk);
  } finally { global.fetch = real; clearInterval(keepAlive); }
});

test('the agenda is built from the official calendar, with Madrid times and today\'s values', () => {
  const { buildAgenda, madridWhen } = require('../.foundation-test-build/modules/hunter/agenda.js');
  assert.equal(madridWhen('2026-12-10', 8, 30), 'Jueves 10 dic · 14:30 (Madrid)');
  assert.equal(madridWhen('2026-03-12', 8, 30), 'Jueves 12 mar · 13:30 (Madrid)'); // EE. UU. ya en horario de verano, España no
  const ctx = { clNow: 225000, clUp: 2, cpiNow: 3.9, cpiEma: 3.5, cpiMax12: 4.25, pceNow: 3.1, pceEma: 2.9, gap: 0.4, michNow: 52, permitYoY: -7 };
  const a = buildAgenda({ cpi: ['2026-12-10'], fomc: ['2026-12-09'], claims: ['2026-12-03'], pce: ['2026-12-23'] }, ctx, '2026-12-01', 20);
  assert.deepEqual(a.filter(x => !x.title.startsWith('PMI')).slice(0, 4).map(x => x.title), ['Subsidios por desempleo', 'Empleo de noviembre (BLS)', 'Decisión de la Fed', 'IPC de noviembre (BLS)']);
  assert.ok(a.find(x => x.title === 'IPC de noviembre (BLS)').ifs[0].includes('4,25 %'));
  assert.ok(a.find(x => x.title === 'Decisión de la Fed').ifs[0].includes('+40 pb'));
  // sin calendario: subsidios el próximo jueves y empleo el primer viernes
  const b = buildAgenda(undefined, ctx, '2027-01-02');
  assert.equal(b.find(x => x.title.startsWith('Subsidios')).date, '2027-01-07');
  assert.equal(b.find(x => x.title.startsWith('Empleo')).date, '2027-01-08');
  assert.ok(b.every(x => x.date >= '2027-01-02'));
});

test('Fed meeting days are read from its calendar page (decision = last day)', () => {
  const { parseFomc, buildAgenda } = require('../.foundation-test-build/modules/hunter/agenda.js');
  const row = (m, d) => `<div class="row fomc-meeting"><div class="fomc-meeting__month col-xs-5"><strong>${m}</strong></div><div class="fomc-meeting__date col-xs-4">${d}</div></div>`;
  const html = `<h4><a id="1">2027 FOMC Meetings</a></h4>${row('January', '26-27')}${row('Apr/May', '30-1*')}${row('December', '14-15*')}` +
    `<h4><a id="2">2026 FOMC Meetings</a></h4>${row('December', '8-9*')}${row('March', '10 (notation vote)')}`;
  assert.deepEqual(parseFomc(html), ['2026-12-09', '2027-01-27', '2027-05-01', '2027-12-15']);
  const ctx = { clNow: 1, clUp: 0, cpiNow: 1, cpiEma: 1, cpiMax12: 1, pceNow: 1, pceEma: 1, gap: 0, michNow: 60, permitYoY: 0 };
  assert.equal(buildAgenda({}, ctx, '2026-12-01').find(x => x.title === 'Decisión de la Fed').date, '2026-12-09'); // respaldo
});


test('the method formulas (M20) and the weekly evolution come out of the data', () => {
  const { evolution, knownOn, fridaysBefore } = require('../.foundation-test-build/modules/hunter/evolution.js');
  const r = computeReading(baseline, breadth, true);
  assert.equal(r.formulas.buy.length, 4);
  assert.equal(r.formulas.sell.length, 3);
  assert.ok(r.formulas.buy.every(s => typeof s.ok === 'boolean' && s.detail && s.source));
  assert.equal(r.formulas.buy[0].ok, !(r.families[0].note.startsWith('IPC sobre')));
  assert.ok(!('p4b' in r.cards));
  assert.ok(r.cards.p3.some(c => c.id === 'm1') && r.cards.p3.some(c => c.id === 'uscli') && !r.cards.p3.some(c => c.id === 'hy'));
  // un dato mensual no se conoce hasta que se publica: el IPC de octubre no existe el 1 de noviembre
  const k = knownOn(baseline, '2026-11-01');
  assert.ok(k.fred.CPIAUCNS.every(p => p.period <= '2026-09-19'));
  assert.deepEqual(fridaysBefore('2026-12-01', 2), ['2026-11-27', '2026-11-20']);
  const e = evolution(baseline, breadth, r, 4);
  // las 9 señales que votan: o siguen igual o aparecen como cambio
  assert.equal(e.steady.length + e.changes.filter(c => c.kind === 'signal').length, 9);
  assert.ok(e.changes.every(c => ['signal', 'verdict', 'step', 'event'].includes(c.kind)));
  assert.ok(e.timeline.every(t => t.changes.length > 0));
});

test('calculator conversions: QQQ 660 → US100 with the same-day official closes, gold to spot via GLD ounces', () => {
  const { gldOunces } = require('../.foundation-test-build/modules/hunter/risk.js');
  // cierres oficiales del 30-nov-2026: NDX 27.065,43 y QQQ 658,15
  assert.ok(Math.abs(660 * 27065.43 / 658.15 - 27139) < 5); // referencia del usuario en su CFD: 27.139
  // ficha del GLD (17-sep-2026): 400,52 $ con el oro a 4.368,10 $
  assert.ok(Math.abs(gldOunces('2026-09-17') - 0.091693) < 1e-6);
  assert.ok(gldOunces('2027-09-17') < gldOunces('2026-09-17') * 0.9961);
  const spot = 332.15 / gldOunces('2026-11-30');
  assert.ok(spot > 3615 && spot < 3635, `oro al contado ${spot}`); // el futuro de febrero cotizaba a 3.665,8
});

test('NFP (M04) is a coincident card read by its 3-month trend, with its own date in the agenda', () => {
  const r = computeReading(baseline, breadth, true);
  const c = r.cards.p3c.find(x => x.id === 'nfp');
  assert.ok(c && /media de 3 meses/.test(c.prev));
  assert.ok(!/jueves/.test(c.act) || /viernes/.test(c.act) || !/próximo/.test(c.act), c.act); // no debe apuntar a los subsidios
  assert.ok(!r.coincident.some(x => x.label.startsWith('Empleo')));
});

test('regime quadrant (M08): next step of the cycle and quadrant changes flagged as forward or backward', () => {
  const r = computeReading(baseline, breadth, true);
  const CYCLE = ['Boom desinflacionario', 'Boom inflacionario', 'Estanflación', 'Crisis deflacionaria'];
  assert.equal(r.regime.next.name, CYCLE[(CYCLE.indexOf(r.regime.name) + 1) % 4]);
  assert.ok(r.regime.next.condition && r.regime.next.now);
  for (const s of r.regime.shifts) assert.equal(s.forward, CYCLE[(CYCLE.indexOf(s.from) + 1) % 4] === s.to);
});

test('quadrant changes need 2 consecutive months (M20) and the fourth regime is called «Crisis deflacionaria» (M08)', () => {
  const r = computeReading(baseline, breadth, true);
  assert.ok(!JSON.stringify(r.regime).includes('Recesión'));
  for (const s of r.regime.shifts) {
    const i = r.regime.trail.findIndex(p => p.d === s.d);
    if (i >= 0 && i + 1 < r.regime.trail.length) {
      const q = p => p.x >= 0 ? (p.y >= 0 ? 'Boom inflacionario' : 'Boom desinflacionario') : (p.y >= 0 ? 'Estanflación' : 'Crisis deflacionaria');
      assert.equal(q(r.regime.trail[i]), s.to); assert.equal(q(r.regime.trail[i + 1]), s.to);
    }
  }
  assert.ok(r.regime.events.every((e, i, a) => i === 0 || a[i - 1].d >= e.d));
});

test('Fed: the FOMC statement gives the new target range the same day (FRED only adds it once in force)', async () => {
  const { parseFedTarget, withFedDecision } = require('../.foundation-test-build/modules/hunter/fetch-raw.js');
  const html = '<p>the Committee decided to raise the target range for the federal funds rate by 1/4 percentage point to 4 to 4-1/4 percent.</p>';
  assert.deepEqual(parseFedTarget(html), { lower: 4, upper: 4.25 });
  assert.deepEqual(parseFedTarget('decided to maintain the target range for the federal funds rate at 3-3/4 to 4 percent'), { lower: 3.75, upper: 4 });
  assert.equal(parseFedTarget('nothing here'), null);
  const fed = [{ period: '2026-12-08', value: 4 }, { period: '2026-12-09', value: 4 }];
  const got = await withFedDecision(fed, '2026-12-09', ['2026-12-09'], async () => html);
  assert.deepEqual(got.at(-1), { period: '2026-12-10', value: 4.25 });
  assert.equal((await withFedDecision(fed, '2026-12-09', ['2026-12-09'], async () => null)).length, 2); // aún sin comunicado
  assert.equal((await withFedDecision([...fed, { period: '2026-12-10', value: 4.25 }], '2026-12-10', ['2026-12-09'], async () => html)).length, 3); // FRED ya lo tiene
});

test('what changed since yesterday uses the real publication day, and a Fed move is reported', () => {
  const { stampSeen } = require('../.foundation-test-build/modules/hunter/fetch-raw.js');
  const { knownOn, diffReadings } = require('../.foundation-test-build/modules/hunter/evolution.js');
  const before = { fetchedAt: '', fred: { CPIAUCSL: [{ period: '2026-10-01', value: 1 }] }, yahoo: {}, cli: { G7: [{ period: '2026-10', value: 1 }], G20: [], USA: [] } };
  const now = { ...before, fred: { CPIAUCSL: [{ period: '2026-10-01', value: 1 }] }, cli: { G7: [{ period: '2026-10', value: 1 }, { period: '2026-11', value: 2 }], G20: [], USA: [] } };
  const seen = stampSeen(now, before, '2026-12-07');
  assert.deepEqual(seen, { 'cli:G7': { '2026-11': '2026-12-07' } });
  const raw = { ...now, seen };
  assert.equal(knownOn(raw, '2026-12-06').cli.G7.length, 1);
  assert.equal(knownOn(raw, '2026-12-08').cli.G7.length, 2); // ya se conocía el 8 (antes se suponían 40 días: el 11)
  const r = computeReading(baseline, breadth, false);
  const ch = diffReadings({ ...r, fedRate: 4 }, { ...r, fedRate: 4.25 });
  assert.deepEqual(ch.find(c => c.kind === 'event'), { kind: 'event', label: 'La Fed sube los tipos', from: '3,75–4,00 %', to: '4,00–4,25 %', effect: 'bear' });
  assert.ok(diffReadings(r, r).every(c => !/se cumplía|deja de cumplirse/.test(c.from + c.to)));
});

test('M04: on 3 Dec 2026 (Gregory sold US100/US500/US30) the radar must not say «wait»: 3+ leading indicators against + price', () => {
  const { knownOn, breadthOn } = require('../.foundation-test-build/modules/hunter/evolution.js');
  const r = computeReading(knownOn(baseline, '2026-12-03'), breadthOn(breadth, '2026-12-03'), true);
  assert.equal(r.lead.side, 'bear');
  assert.ok(r.lead.bear.length >= 3 && (r.lead.filter.on || r.lead.bear.length > r.lead.bull.length));
  assert.ok(r.lead.filter.on); // inflación subiendo con la Fed restrictiva: las señales a favor no cuentan (M20)
  assert.ok(!r.lead.bear.concat(r.lead.bull).some(v => v.id === 'mich' || v.id === 'sox')); // no son adelantados del método
  assert.notEqual(r.lead.price, 'bull'); // con el SPX: entre o bajo sus medias, nunca sobre ellas
  assert.equal(r.verdict.label, 'Sesgo bajista');
  assert.match(r.verdict.sub, /vender rebotes|zona de venta/);
  assert.ok(r.lead.bear.some(v => v.id === 'y2')); // el 2 años ya descontaba la subida del 9-dic
});

test('M03 cycle phase: CLI G7 above 100 and flat in Nov 2026 = phase 3 (peak forming); on 3 Dec the reading said «sell the rebound»', () => {
  const { knownOn, breadthOn } = require('../.foundation-test-build/modules/hunter/evolution.js');
  const now = computeReading(baseline, breadth, false);
  assert.equal(now.phase.n, 3);
  assert.ok(now.phase.level > 100 && now.phase.peak);
  const d3 = computeReading(knownOn(baseline, '2026-12-03'), breadthOn(breadth, '2026-12-03'), true);
  assert.equal(d3.phase.n, 2); // el CLI de noviembre aún no se había publicado
  assert.match(d3.verdict.sub, /zona de venta|vender rebotes/);
});

const voters0 = r => [...r.lead.bear, ...r.lead.bull, ...r.lead.neutral].map(v => v.id);
test('SOX and oil are gauges next to the verdict: shown, but they never vote', () => {
  const r = computeReading(baseline, breadth, false);
  assert.deepEqual(r.lead.gauges.map(g => g.id), ['rot', 'sox', 'oil', 'cugold']); // cobre/oro: termómetro del laboratorio
  assert.ok(r.lab.every(l => !voters0(r).includes(l.id))); // el laboratorio nunca vota
  const voters = [...r.lead.bear, ...r.lead.bull, ...r.lead.neutral].map(v => v.id);
  assert.ok(!voters.includes('sox') && !voters.includes('oil'));
  assert.equal(voters.length, 9);
  assert.ok(!voters.includes('cpi') && voters.includes('retail') && voters.includes('capgoods'));
});

test('step 4 is daily: XLY, XLP and XLF/XLP cards, a 5-session rotation alert, and the slow cards are hidden but still vote', () => {
  const { knownOn, breadthOn } = require('../.foundation-test-build/modules/hunter/evolution.js');
  const r = computeReading(baseline, breadth, false);
  const shown = r.cards.p4.filter(c => !c.hidden).map(c => c.id);
  assert.deepEqual(shown, ['xlyxlp', 'xly', 'xlp', 'xlfxlp']);
  assert.ok(r.cards.p4.find(c => c.id === 'roc12').hidden && r.lead.bear.concat(r.lead.bull).some(v => v.id === 'roc12'));
  assert.equal(r.rotation.days.length, 5);
  // 8-dic: el XLP sube y el XLY cae en 5 sesiones → rotación defensiva
  const d8 = computeReading(knownOn(baseline, '2026-12-08'), breadthOn(breadth, '2026-12-08'), true);
  assert.equal(d8.rotation.alert.tone, 'bear');
  assert.ok(r.sectors.every(s => Number.isFinite(s.d1) && Number.isFinite(s.w1)));
});

test('agenda: una publicación cuya hora ya pasó deja paso a la siguiente', () => {
  const { buildAgenda } = require('../.foundation-test-build/modules/hunter/agenda.js');
  const ctx = { clNow: 200000, clUp: 0, cpiNow: 3, cpiEma: 3, cpiMax12: 3, pceNow: 3, pceEma: 3, gap: 0, michNow: 50, permitYoY: 0 };
  const rel = { pce: ['2026-12-23', '2027-01-29'] };
  const before = buildAgenda(rel, ctx, '2026-12-23', 20, Date.parse('2026-12-23T12:00:00Z')).find(a => a.title.startsWith('PCE'));
  const after = buildAgenda(rel, ctx, '2026-12-23', 20, Date.parse('2026-12-23T14:00:00Z')).find(a => a.title.startsWith('PCE'));
  assert.equal(before.date, '2026-12-23'); // 08:30 NY = 13:30 UTC: aún no ha salido
  assert.equal(after.date, '2027-01-29'); // ya salió: la siguiente
  const thu = buildAgenda({}, ctx, '2026-12-24', 20, Date.parse('2026-12-24T14:00:00Z')).find(a => a.title.startsWith('Subsidios'));
  assert.equal(thu.date, '2026-12-31'); // sin calendario: el jueves siguiente
});
