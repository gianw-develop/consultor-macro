/** Descarga de las series del Radar Cazador: FRED, OCDE y Yahoo, sin claves. Sin dependencias de Next. */
import type { Point } from "./math";
import type { Raw } from "./compute";

export const FRED_SERIES = ["PCEPI", "PCEPILFE", "CPIAUCNS", "CPIAUCSL", "CORESTICKM159SFRBATL", "DGS2", "DGS10", "DFEDTARU", "T10Y2Y", "BAMLH0A0HYM2", "IC4WSA", "PERMIT", "UMCSENT", "NEWORDER", "A191RL1Q225SBEA", "GDPNOW", "PAYEMS", "UNRATE", "RSAFS"];
/** Si Yahoo no responde, estos índices salen de FRED (cierre oficial, con un día de retraso). */
export const FRED_FALLBACK: Record<string, string> = { "^GSPC": "SP500", "^NDX": "NASDAQ100", "^DJI": "DJIA", "^VIX": "VIXCLS", "CL=F": "DCOILWTICO" };
export const YAHOO_SERIES = ["XLY", "XLP", "XLI", "XLF", "XLK", "XLC", "XLB", "XLE", "XLRE", "XLV", "XLU", "^GSPC", "^NDX", "^DJI", "^SOX", "^VIX", "IWM", "SPY", "HG=F", "GC=F", "DX-Y.NYB", "CL=F", "QQQ", "DIA", "GLD"];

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

/** Hasta 3 intentos ante errores pasajeros (429, 5xx, red), con espera creciente. */
async function get(url: string, timeoutMs = 12_000): Promise<string | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(r => setTimeout(r, 600 * attempt + Math.random() * 400));
    try {
      const r = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (r.ok) return await r.text();
      if (r.status !== 429 && r.status < 500) return null;
    } catch { /* reintento */ }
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

export type FetchResult = { raw: Raw; ok: number; total: number; fredOk: number; yahooOk: number; cliOk: boolean };

export async function fetchRaw(now = new Date()): Promise<FetchResult> {
  const start = `${now.getUTCFullYear() - 3}-01-01`;
  const fredSlot = limiter(6), yahooSlot = limiter(8);
  const fredJobs = FRED_SERIES.map(async id => [id, parseFred(await fredSlot(() => get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`)) ?? "")] as const);
  const yahooJobs = YAHOO_SERIES.map(async s => [s, parseYahoo(await yahooSlot(() => get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=2y&interval=1d`)) ?? "")] as const);
  const cliJob = get(`https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI/G7+USA+G20.M.LI...AA...H?startPeriod=${now.getUTCFullYear() - 3}-01&dimensionAtObservation=AllDimensions&format=csvfilewithlabels`, 20_000);
  const backupJobs = Object.entries(FRED_FALLBACK).map(async ([y, id]) => [y, parseFred(await fredSlot(() => get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${start}`)) ?? "")] as const);
  const [fred, yahoo, cliCsv, alt] = await Promise.all([Promise.all(fredJobs), Promise.all(yahooJobs), cliJob, Promise.all(backupJobs)]);
  const cli = cliCsv ? parseCli(cliCsv) : { G7: [], G20: [], USA: [] };
  const yahooMap: Record<string, Point[]> = Object.fromEntries(yahoo);
  const fredOk = fred.filter(([, p]) => p.length > 0).length, yahooOk = yahoo.filter(([, p]) => p.length > 0).length;
  for (const [y, p] of alt) if (!yahooMap[y]?.length && p.length) yahooMap[y] = p;
  const raw: Raw = { fetchedAt: now.toISOString(), fred: Object.fromEntries(fred), yahoo: yahooMap, cli };
  return { raw, ok: fredOk + yahooOk + (cli.G7.length ? 1 : 0), total: FRED_SERIES.length + YAHOO_SERIES.length + 1, fredOk, yahooOk, cliOk: cli.G7.length > 0 };
}

/** Completa con la copia de respaldo cualquier serie que no haya llegado. */
export function mergeRaw(fresh: Raw, backup: Raw): Raw {
  const pick = (a: Point[] | undefined, b: Point[] | undefined) => a && a.length ? a : b ?? [];
  const keys = (x: Record<string, Point[]>, y: Record<string, Point[]>) => [...new Set([...Object.keys(x), ...Object.keys(y)])];
  return {
    fetchedAt: fresh.fetchedAt,
    fred: Object.fromEntries(keys(fresh.fred, backup.fred).map(k => [k, pick(fresh.fred[k], backup.fred[k])])),
    yahoo: Object.fromEntries(keys(fresh.yahoo, backup.yahoo).map(k => [k, pick(fresh.yahoo[k], backup.yahoo[k])])),
    cli: { G7: pick(fresh.cli.G7, backup.cli.G7), G20: pick(fresh.cli.G20, backup.cli.G20), USA: pick(fresh.cli.USA, backup.cli.USA) },
  };
}
