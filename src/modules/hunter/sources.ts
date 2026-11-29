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
import { fetchRaw, mergeRaw } from "./fetch-raw";

const BACKUP = baseline as unknown as Raw;
const BREADTH = breadthSnapshot as unknown as Breadth;

const cachedRaw = unstable_cache(async () => {
  const { raw, ok, total } = await fetchRaw();
  if (ok < total * 0.6) throw new Error(`fuentes insuficientes: ${ok}/${total}`);
  return raw;
}, ["hunter-raw-v1"], { revalidate: 15 * 60 });

export async function getHunterReading(budgetMs = 3000): Promise<{ reading: Reading; pending: Promise<unknown> | null }> {
  const job = cachedRaw();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  try {
    const raw = await Promise.race([job, timeout]);
    if (raw) return { reading: computeReading(mergeRaw(raw, BACKUP), BREADTH, true), pending: null };
    return { reading: computeReading(BACKUP, BREADTH, false), pending: job.catch(() => null) };
  } catch {
    return { reading: computeReading(BACKUP, BREADTH, false), pending: null };
  }
}

/** Precios de cierre para la calculadora (ETF e índice del mismo día). */
export async function getCalculatorRefs(budgetMs = 3000) {
  const job = cachedRaw();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  let raw: Raw = BACKUP;
  try { raw = mergeRaw((await Promise.race([job, timeout])) ?? BACKUP, BACKUP); } catch { /* respaldo */ }
  const pair = (etf: string, index: string) => {
    const e = raw.yahoo[etf] ?? [], i = new Map((raw.yahoo[index] ?? []).map(p => [p.period, p.value]));
    for (let k = e.length - 1; k >= 0; k--) { const v = i.get(e[k].period); if (v) return { date: e[k].period, etf: e[k].value, index: v, factor: v / e[k].value }; }
    return null;
  };
  return { QQQ: pair("QQQ", "^NDX"), DIA: pair("DIA", "^DJI"), GLD: pair("GLD", "GC=F"), SPY: pair("SPY", "^GSPC") };
}
