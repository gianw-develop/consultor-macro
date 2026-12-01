import "server-only";
/**
 * Lectura del Radar Cazador para las páginas. Las series se guardan en la caché de Next 15 minutos.
 * La página nunca espera más de ~3 s: si las fuentes tardan, usa la copia de respaldo (baseline.json)
 * y la descarga sigue en segundo plano para la próxima visita.
 */
import { unstable_cache } from "next/cache";
import baseline from "./baseline.json";
import breadthSnapshot from "./breadth.json";
import { computeReading, type Breadth, type Raw, type Reading } from "./compute";
import { FRED_SERIES, YAHOO_SERIES, fetchRaw, mergeRaw } from "./fetch-raw";

const BACKUP = baseline as unknown as Raw;
const BREADTH = breadthSnapshot as unknown as Breadth;

export type Feed = "live" | "partial" | "backup";

// Se guarda lo que haya llegado, serie a serie (lo que falte sale de la copia); solo se descarta si casi nada responde.
const cachedRaw = unstable_cache(async () => {
  const r = await fetchRaw();
  if (r.fredOk + r.yahooOk < 8) throw new Error(`fuentes insuficientes: FRED ${r.fredOk}/${FRED_SERIES.length}, Yahoo ${r.yahooOk}/${YAHOO_SERIES.length}`);
  const feed: Feed = r.fredOk >= FRED_SERIES.length * 0.8 && r.yahooOk >= YAHOO_SERIES.length * 0.8 && r.cliOk ? "live" : "partial";
  if (feed === "partial") console.warn(`[hunter] datos parciales: FRED ${r.fredOk}/${FRED_SERIES.length}, Yahoo ${r.yahooOk}/${YAHOO_SERIES.length}, OCDE ${r.cliOk ? "sí" : "no"}`);
  return { raw: r.raw, feed };
}, ["hunter-raw-v2"], { revalidate: 15 * 60 });

export async function getHunterReading(budgetMs = 3000): Promise<{ reading: Reading & { feed: Feed }; pending: Promise<unknown> | null }> {
  const job = cachedRaw();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  const backup = () => ({ ...computeReading(BACKUP, BREADTH, false), feed: "backup" as Feed });
  try {
    const got = await Promise.race([job, timeout]);
    if (got) return { reading: { ...computeReading(mergeRaw(got.raw, BACKUP), BREADTH, got.feed === "live"), feed: got.feed }, pending: null };
    return { reading: backup(), pending: job.catch(() => null) };
  } catch (e) {
    console.warn(`[hunter] usando copia de respaldo: ${e instanceof Error ? e.message : e}`);
    return { reading: backup(), pending: null };
  }
}

/** Precios de cierre para la calculadora (ETF e índice del mismo día). */
export async function getCalculatorRefs(budgetMs = 3000) {
  const job = cachedRaw();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  let raw: Raw = BACKUP;
  try { raw = mergeRaw((await Promise.race([job, timeout]))?.raw ?? BACKUP, BACKUP); } catch { /* respaldo */ }
  const pair = (etf: string, index: string) => {
    const e = raw.yahoo[etf] ?? [], i = new Map((raw.yahoo[index] ?? []).map(p => [p.period, p.value]));
    for (let k = e.length - 1; k >= 0; k--) { const v = i.get(e[k].period); if (v) return { date: e[k].period, etf: e[k].value, index: v, factor: v / e[k].value }; }
    return null;
  };
  return { QQQ: pair("QQQ", "^NDX"), DIA: pair("DIA", "^DJI"), GLD: pair("GLD", "GC=F"), SPY: pair("SPY", "^GSPC") };
}
