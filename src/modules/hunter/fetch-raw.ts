/** Descarga de las series del Radar Cazador: FRED, OCDE y Yahoo, sin claves. Sin dependencias de Next. */
import type { Point } from "./math";
import type { Raw } from "./compute";
import { FOMC_FALLBACK, RELEASES, parseFomc, type Releases } from "./agenda";

export const FRED_SERIES = ["PCEPI", "PCEPILFE", "CPIAUCNS", "CPIAUCSL", "CORESTICKM159SFRBATL", "DGS2", "DGS10", "DFEDTARU", "T10Y2Y", "IC4WSA", "PERMIT", "UMCSENT", "NEWORDER", "M1REAL", "A191RL1Q225SBEA", "PAYEMS", "UNRATE", "RSAFS", "BAA10Y", "TEMPHELPS", "DRTSCILM", "T10Y3M", "NFCI", "HTRUCKSSAAR"];
/** Si Yahoo no responde, estos índices salen de FRED (cierre oficial, con un día de retraso). */
export const FRED_FALLBACK: Record<string, string> = { "^GSPC": "SP500", "^NDX": "NASDAQ100", "^DJI": "DJIA", "^VIX": "VIXCLS", "CL=F": "DCOILWTICO" };
export const YAHOO_SERIES = ["XLY", "XLP", "XLI", "XLF", "XLK", "XLC", "XLB", "XLE", "XLRE", "XLV", "XLU", "^GSPC", "^NDX", "^DJI", "^SOX", "^VIX", "SPY", "GC=F", "DX-Y.NYB", "CL=F", "QQQ", "DIA", "GLD", "HG=F"];

// Accept-Language explícito: el servidor de la OCDE responde 500 al "*" que manda fetch por defecto.
const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; consultormacro/1.0)", Accept: "text/csv,application/json,*/*", "Accept-Language": "en" };

/** Ejecuta tareas con un máximo de `n` a la vez. */
function limiter(n: number) {
  let active = 0; const queue: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (active >= n) await new Promise<void>(r => queue.push(r));
    active++;
    try { return await task(); } finally { active--; queue.shift()?.(); }
  };
}

/** Hasta `tries` intentos ante errores pasajeros (429, 5xx, red), con espera creciente. */
async function get(url: string, timeoutMs = 12_000, tries = 3): Promise<string | null> {
  for (let attempt = 0; attempt < tries; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 600 * attempt + Math.random() * 400));
    try {
      const r = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (r.ok) return await r.text();
      if (r.status !== 429 && r.status < 500) return null;
    } catch { return null; } // tiempo agotado o red caída: no se reintenta
  }
  return null;
}

export function parseFred(csv: string): Point[] {
  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2 || !/^(observation_date|DATE),/i.test(lines[0])) return [];
  return lines.slice(1).flatMap(l => { const [d, v] = l.split(","); const n = Number(v); return /^\d{4}-\d{2}-\d{2}$/.test(d ?? "") && v && v !== "." && Number.isFinite(n) ? [{ period: d, value: n }] : []; });
}

/** Cierres sin ajustar (los cocientes sectoriales se leen así en TradingView). */
export function parseYahoo(json: string): Point[] {
  try {
    const r = JSON.parse(json)?.chart?.result?.[0];
    const ts: unknown = r?.timestamp, c: unknown = r?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(ts) || !Array.isArray(c)) return [];
    const map = new Map<string, number>();
    ts.forEach((t, i) => { const v = c[i]; if (typeof t === "number" && typeof v === "number" && Number.isFinite(v)) map.set(new Date(t * 1000).toISOString().slice(0, 10), v); });
    return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, value]) => ({ period, value }));
  } catch { return []; }
}

export function parseCli(csv: string): Raw["cli"] {
  const out: Raw["cli"] = { G7: [], G20: [], USA: [] };
  const lines = csv.trim().split(/\r?\n/), head = lines[0]?.split(",") ?? [];
  const a = head.indexOf("REF_AREA"), p = head.indexOf("TIME_PERIOD"), v = head.indexOf("OBS_VALUE");
  if (a < 0 || p < 0 || v < 0) return out;
  for (const l of lines.slice(1)) {
    const c = l.split(","), area = c[a] as keyof Raw["cli"], n = Number(c[v]);
    if (area in out && /^\d{4}-\d{2}$/.test(c[p] ?? "") && n > 80 && n < 120) out[area].push({ period: c[p], value: n });
  }
  (Object.keys(out) as (keyof Raw["cli"])[]).forEach(k => out[k].sort((x, y) => x.period.localeCompare(y.period)));
  return out;
}

/** Histórico de Nasdaq (sirve desde servidores donde Yahoo devuelve 429). Fechas MM/DD/YYYY y cierres con "$" y ",". */
export function parseNasdaq(json: string): Point[] {
  try {
    const rows: unknown = JSON.parse(json)?.data?.tradesTable?.rows;
    if (!Array.isArray(rows)) return [];
    const out = rows.flatMap((r: { date?: string; close?: string }) => {
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(r?.date ?? ""), v = Number(String(r?.close ?? "").replace(/[$,]/g, ""));
      return m && Number.isFinite(v) && v > 0 ? [{ period: `${m[3]}-${m[1]}-${m[2]}`, value: v }] : [];
    });
    return out.sort((x, y) => x.period.localeCompare(y.period));
  } catch { return []; }
}

/** Histórico oficial del VIX en CBOE (CSV con DATE MM/DD/YYYY y CLOSE). */
export function parseCboe(csv: string, since: string): Point[] {
  const lines = csv.trim().split(/\r?\n/), head = lines[0]?.split(",") ?? [];
  const d = head.indexOf("DATE"), c = head.indexOf("CLOSE");
  if (d < 0 || c < 0) return [];
  return lines.slice(1).flatMap(l => {
    const x = l.split(","), m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x[d] ?? ""), v = Number(x[c]);
    const period = m ? `${m[3]}-${m[1]}-${m[2]}` : "";
    return m && period >= since && Number.isFinite(v) && v > 0 ? [{ period, value: v }] : [];
  });
}

/** API oficial de FRED (JSON). Solo se usa si hay FRED_API_KEY: la descarga CSV no responde desde Vercel. */
export function parseFredApi(json: string): Point[] {
  try {
    const obs: unknown = JSON.parse(json)?.observations;
    if (!Array.isArray(obs)) return [];
    return obs.flatMap((o: { date?: string; value?: string }) => { const n = Number(o?.value); return /^\d{4}-\d{2}-\d{2}$/.test(o?.date ?? "") && o?.value !== "." && Number.isFinite(n) ? [{ period: o.date as string, value: n }] : []; });
  } catch { return []; }
}

// Respaldo de precios cuando Yahoo no responde: ETF e índices de Nasdaq; VIX de CBOE.
const NASDAQ: Record<string, [string, "etf" | "index"]> = {
  ...Object.fromEntries(["XLY", "XLP", "XLI", "XLF", "XLK", "XLC", "XLB", "XLE", "XLRE", "XLV", "XLU", "SPY", "QQQ", "DIA", "GLD"].map(t => [t, [t, "etf"] as [string, "etf"]])),
  "^NDX": ["NDX", "index"], "^SOX": ["SOX", "index"],
};
// Índices sin licencia en Nasdaq: se prolongan con su ETF, escalado en el último día común con la copia.
const PROXY: Record<string, string> = { "^GSPC": "SPY", "^DJI": "DIA", "GC=F": "GLD" };

/** Prolonga `index` (copia) con los movimientos del ETF fresco a partir del último día que ambos comparten. */
export function extendWithEtf(index: Point[], etf: Point[]): Point[] {
  const byDate = new Map(etf.map(p => [p.period, p.value]));
  for (let k = index.length - 1; k >= 0; k--) {
    const e = byDate.get(index[k].period);
    if (!e) continue;
    const f = index[k].value / e;
    return [...index.slice(0, k + 1), ...etf.filter(p => p.period > index[k].period).map(p => ({ period: p.period, value: p.value * f }))];
  }
  return [];
}

export type FetchResult = { raw: Raw; ok: number; total: number; fredOk: number; yahooOk: number; cliOk: boolean; altOk: number; via: string[] };

export async function fetchRaw(now = new Date(), backup?: Raw, fredKey = process.env.FRED_API_KEY?.trim()): Promise<FetchResult> {
  const start = `${now.getUTCFullYear() - 3}-01-01`, today = now.toISOString().slice(0, 10), since2y = `${now.getUTCFullYear() - 2}-${today.slice(5)}`;
  const fredSlot = limiter(6), yahooSlot = limiter(8), nasdaqSlot = limiter(6);
  const via: string[] = [];

  const fredOne = async (id: string, timeout?: number) => fredKey
    ? parseFredApi(await get(`https://api.stlouisfed.org/fred/series/observations?series_id=${id}&api_key=${encodeURIComponent(fredKey)}&file_type=json&observation_start=${start}`, timeout) ?? "")
    : parseFred(await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`, timeout) ?? "");
  // FRED: una serie de prueba primero; si no responde, no se espera a las demás (desde Vercel la descarga CSV se cuelga).
  const fredBlock = async () => {
    const canary = await fredOne(FRED_SERIES[0], 6_000);
    if (!canary.length) return { fred: FRED_SERIES.map(id => [id, [] as Point[]] as const), alt: [] as (readonly [string, Point[]])[] };
    via.push(fredKey ? "FRED API" : "FRED");
    const rest = await Promise.all(FRED_SERIES.slice(1).map(async id => [id, await fredSlot(() => fredOne(id))] as const));
    const alt = await Promise.all(Object.entries(FRED_FALLBACK).map(async ([y, id]) => [y, await fredSlot(() => fredOne(id))] as const));
    return { fred: [[FRED_SERIES[0], canary] as const, ...rest], alt };
  };

  const priceBlock = async () => {
    const yahoo = await Promise.all(YAHOO_SERIES.map(async s => [s, parseYahoo(await yahooSlot(() => get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=2y&interval=1d`, 8_000, 2)) ?? "")] as const));
    const map: Record<string, Point[]> = Object.fromEntries(yahoo);
    // Yahoo a veces deja un día de mercado sin cierre en la serie larga: si en los últimos 2 meses falta un día que sí tienen
    // la mayoría de las series, se vuelve a pedir la serie corta (3 meses) y se rellena ese hueco.
    {
      const recent = (p: Point[]) => p.filter(x => x.period >= addDay(today, -62));
      const count = new Map<string, number>(); const withData = yahoo.filter(([, p]) => p.length);
      for (const [, p] of withData) for (const x of recent(p)) count.set(x.period, (count.get(x.period) ?? 0) + 1);
      const marketDays = [...count].filter(([, n]) => n >= withData.length / 2).map(([d]) => d);
      await Promise.all(withData.map(async ([sym, p]) => {
        const have = new Set(recent(p).map(x => x.period)), missing = marketDays.filter(d => !have.has(d));
        if (!missing.length) return;
        const short = parseYahoo(await yahooSlot(() => get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?range=3mo&interval=1d`, 8_000, 2)) ?? "");
        const fill = short.filter(x => missing.includes(x.period));
        if (fill.length) map[sym] = [...map[sym], ...fill].sort((a, b) => a.period.localeCompare(b.period));
      }));
    }
    const yahooOk = yahoo.filter(([, p]) => p.length > 0).length;
    if (yahooOk) via.push("Yahoo");
    let altOk = 0;
    const missing = (s: string) => !map[s]?.length;
    await Promise.all(Object.entries(NASDAQ).filter(([s]) => missing(s)).map(async ([s, [sym, cls]]) => {
      const p = parseNasdaq(await nasdaqSlot(() => get(`https://api.nasdaq.com/api/quote/${encodeURIComponent(sym)}/historical?assetclass=${cls}&fromdate=${since2y}&todate=${today}&limit=9999`, 10_000)) ?? "");
      if (p.length) { map[s] = p; altOk++; }
    }));
    if (missing("^VIX")) { const p = parseCboe(await get("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv", 10_000) ?? "", since2y); if (p.length) { map["^VIX"] = p; altOk++; } }
    if (altOk) via.push("Nasdaq/CBOE");
    return { map, yahooOk, altOk };
  };

  // Calendario oficial de publicaciones (solo con la clave de la API de FRED).
  const releasesJob = fredKey ? Promise.all(Object.entries(RELEASES).map(async ([k, id]) => {
    const txt = await fredSlot(() => get(`https://api.stlouisfed.org/fred/release/dates?release_id=${id}&api_key=${encodeURIComponent(fredKey)}&file_type=json&realtime_start=${today}&include_release_dates_with_no_data=true&sort_order=asc&limit=8`, 8_000, 2));
    let dates: string[] = [];
    try { const j = JSON.parse(txt ?? "null"); dates = (Array.isArray(j?.release_dates) ? j.release_dates : []).map((r: { date?: string }) => r?.date ?? "").filter((d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d >= today); } catch { /* sin calendario */ }
    return [k, dates] as const;
  })).then(r => Object.fromEntries(r.filter(([, d]) => d.length)) as Releases) : Promise.resolve({} as Releases);
  const fomcJob = get("https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm", 8_000, 2).then(h => parseFomc(h ?? "").filter(d => d >= addDay(today, -3)));
  const cliJob = get(`https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI/G7+USA+G20.M.LI...AA...H?startPeriod=${now.getUTCFullYear() - 3}-01&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`, 20_000);
  const [{ fred, alt }, { map, yahooOk, altOk }, cliCsv, releases, fomc] = await Promise.all([fredBlock(), priceBlock(), cliJob, releasesJob, fomcJob]);
  if (fomc.length) releases.fomc = fomc;
  const cli = cliCsv ? parseCli(cliCsv) : { G7: [], G20: [], USA: [] };
  if (cli.G7.length) via.push("OCDE");
  const fredOk = fred.filter(([, p]) => p.length > 0).length;
  for (const [y, p] of alt) if (!map[y]?.length && p.length) map[y] = p;
  if (backup) for (const [idx, etf] of Object.entries(PROXY)) if (!map[idx]?.length && map[etf]?.length) { const p = extendWithEtf(backup.yahoo[idx] ?? [], map[etf]); if (p.length) map[idx] = p; }
  const fredMap: Record<string, Point[]> = Object.fromEntries(fred);
  if (fredMap.DFEDTARU?.length) fredMap.DFEDTARU = await withFedDecision(fredMap.DFEDTARU, today, [...FOMC_FALLBACK, ...(releases.fomc ?? [])], u => get(u, 8_000, 2));
  const raw: Raw = { fetchedAt: now.toISOString(), fred: fredMap, yahoo: map, cli, releases };
  return { raw, ok: fredOk + yahooOk + altOk + (cli.G7.length ? 1 : 0), total: FRED_SERIES.length + YAHOO_SERIES.length + 1, fredOk, yahooOk, cliOk: cli.G7.length > 0, altOk, via };
}

/** «4 to 4-1/4 percent» → 4,25. Rango objetivo de la Fed en el comunicado del FOMC; null si no aparece. */
export function parseFedTarget(html: string): { lower: number; upper: number } | null {
  const num = (t: string) => { const m = /^(\d+)(?:-(\d)\/(\d))?$/.exec(t.trim()); return m ? Number(m[1]) + (m[2] ? Number(m[2]) / Number(m[3]) : 0) : NaN; };
  const m = /target range for the federal funds rate (?:by [\d\-\/]+ percentage points? )?(?:at|to) ([\d\-\/]+) to ([\d\-\/]+) percent/i.exec(html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " "));
  if (!m) return null;
  const lower = num(m[1]), upper = num(m[2]);
  return Number.isFinite(lower) && Number.isFinite(upper) && upper > lower && upper - lower <= 0.5 ? { lower, upper } : null;
}

const addDay = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/**
 * El mismo día de la reunión: FRED no apunta el tipo nuevo hasta que entra en vigor (día siguiente).
 * Si ya hay comunicado del FOMC y el tipo cambia, se añade con su fecha de entrada en vigor.
 */
export async function withFedDecision(fed: Point[], today: string, meetings: string[], fetchText: (url: string) => Promise<string | null>): Promise<Point[]> {
  const lastP = fed[fed.length - 1];
  const day = [...new Set(meetings)].filter(d => d <= today && d >= addDay(today, -3)).sort().pop();
  if (!lastP || !day || lastP.period > day) return fed;
  const t = parseFedTarget(await fetchText(`https://www.federalreserve.gov/newsevents/pressreleases/monetary${day.replace(/-/g, "")}a.htm`) ?? "");
  if (!t || t.upper === lastP.value) return fed;
  return [...fed, { period: addDay(day, 1), value: t.upper }];
}

/** Completa con la copia de respaldo cualquier serie que no haya llegado. */
export function mergeRaw(fresh: Raw, backup: Raw): Raw {
  // Une por periodo: manda la descarga, pero se conservan los datos más nuevos de la copia (p. ej. el tipo de la Fed ya en vigor).
  const pick = (a: Point[] | undefined, b: Point[] | undefined) => {
    if (!a?.length) return b ?? [];
    if (!b?.length) return a;
    const lastA = a[a.length - 1].period;
    const newer = b.filter(p => p.period > lastA);
    return newer.length ? [...a, ...newer] : a;
  };
  const keys = (x: Record<string, Point[]>, y: Record<string, Point[]>) => [...new Set([...Object.keys(x), ...Object.keys(y)])];
  const out: Raw = {
    fetchedAt: fresh.fetchedAt,
    fred: Object.fromEntries(keys(fresh.fred, backup.fred).map(k => [k, pick(fresh.fred[k], backup.fred[k])])),
    yahoo: Object.fromEntries(keys(fresh.yahoo, backup.yahoo).map(k => [k, pick(fresh.yahoo[k], backup.yahoo[k])])),
    cli: { G7: pick(fresh.cli.G7, backup.cli.G7), G20: pick(fresh.cli.G20, backup.cli.G20), USA: pick(fresh.cli.USA, backup.cli.USA) },
    releases: { ...(backup.releases ?? {}), ...(fresh.releases ?? {}) },
  };
  out.seen = stampSeen(out, backup, fresh.fetchedAt.slice(0, 10));
  return out;
}

/** Series diarias o semanales: su retraso es fijo y corto, no hace falta apuntar cuándo se vieron. */
const NO_SEEN = new Set(["DGS2", "DGS10", "T10Y2Y", "DFEDTARU", "IC4WSA"]);
/**
 * Apunta el día en que aparece por primera vez cada dato mensual o trimestral (lo que no estaba en la copia anterior).
 * Así «qué ha cambiado desde ayer» usa la fecha real de publicación y no una estimación.
 */
export function stampSeen(now: Raw, before: Raw, today: string): Record<string, Record<string, string>> {
  const seen: Record<string, Record<string, string>> = {};
  const keep = addDay(today, -240);
  for (const [k, m] of Object.entries(before.seen ?? {})) seen[k] = Object.fromEntries(Object.entries(m).filter(([, d]) => d >= keep));
  const mark = (key: string, pts: Point[], old: Point[] | undefined) => {
    if (!old?.length || !pts.length) return;
    const had = new Set(old.map(p => p.period));
    for (const p of pts.slice(-6)) if (!had.has(p.period) && !seen[key]?.[p.period]) (seen[key] ??= {})[p.period] = today;
  };
  for (const [k, pts] of Object.entries(now.fred)) if (!NO_SEEN.has(k)) mark(`fred:${k}`, pts, before.fred[k]);
  for (const k of ["G7", "G20", "USA"] as const) mark(`cli:${k}`, now.cli[k], before.cli[k]);
  for (const k of Object.keys(seen)) if (!Object.keys(seen[k]).length) delete seen[k];
  return seen;
}
