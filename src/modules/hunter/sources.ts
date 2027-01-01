import "server-only";
/**
 * Lectura del Radar Cazador para las páginas. Las series se guardan en la caché de Next 15 minutos.
 * La página nunca espera más de ~3 s: si las fuentes tardan, usa la copia de respaldo (baseline.json)
 * y la descarga sigue en segundo plano para la próxima visita.
 */
import { unstable_cache } from "next/cache";
import breadthSnapshot from "./breadth.json";
import { computeReading, type Breadth, type Raw, type Reading } from "./compute";
import { FRED_SERIES, YAHOO_SERIES, fetchRaw, mergeRaw } from "./fetch-raw";
import { evolution } from "./evolution";
import { gldOunces } from "./risk";
import { applyLive, livePrices } from "./live-prices";

// La copia de respaldo (~450 KB) se carga al usarla, no al arrancar: Cloudflare limita el tiempo de arranque del worker.
let backupCache: Raw | null = null;
const loadBackup = async (): Promise<Raw> => {
  if (backupCache) return backupCache;
  // En Cloudflare: el archivo estático privado (lo copia el build). En local o en scripts: el archivo del repositorio.
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const assets = (getCloudflareContext().env as { ASSETS?: { fetch(r: Request): Promise<Response> } }).ASSETS;
    if (assets) { const res = await assets.fetch(new Request("https://assets.local/annienexus/datos/radar-respaldo.json")); if (res.ok) return backupCache = await res.json() as Raw; }
  } catch { /* fuera de Cloudflare */ }
  const { readFile } = await import("node:fs/promises"), { join } = await import("node:path");
  return backupCache = JSON.parse(await readFile(join(process.cwd(), "src/modules/hunter/baseline.json"), "utf8")) as Raw;
};
const BREADTH = breadthSnapshot as unknown as Breadth;

export type Feed = "live" | "partial" | "backup";

// Se guarda lo que haya llegado, serie a serie (lo que falte sale de la copia); solo se descarta si casi nada responde.
const cachedRaw = unstable_cache(async () => {
  const BACKUP = await loadBackup();
  const [r, live] = await Promise.all([fetchRaw(new Date(), BACKUP), livePrices()]);
  // Precio del momento (ThetaData vía Weill Terminal) encima del de Yahoo para SPX, NDX, VIX, SPY, QQQ, XLY, XLP y XLF.
  if (live && applyLive(r.raw.yahoo, live)) r.via.push("ThetaData");
  const prices = r.yahooOk + r.altOk;
  if (r.fredOk + prices < 8) throw new Error(`fuentes insuficientes: FRED ${r.fredOk}/${FRED_SERIES.length}, precios ${prices}/${YAHOO_SERIES.length}`);
  // La copia de la Fed la renueva GitHub en cada publicación (L-V); se da por al día si tiene menos de 4 días (fin de semana incluido).
  const backupHours = (Date.now() - Date.parse(BACKUP.fetchedAt)) / 36e5;
  const fredFresh = r.fredOk >= FRED_SERIES.length * 0.8 || backupHours < 96;
  if (!r.fredOk && fredFresh) r.via.unshift(`FRED (copia del ${new Date(BACKUP.fetchedAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })})`);
  const feed: Feed = fredFresh && prices >= YAHOO_SERIES.length * 0.8 && r.cliOk ? "live" : "partial";
  console.info(`[hunter] ${feed}: FRED ${r.fredOk}/${FRED_SERIES.length}, Yahoo ${r.yahooOk}, alternativas ${r.altOk}, OCDE ${r.cliOk ? "sí" : "no"} · ${r.via.join(", ")}`);
  return { raw: r.raw, feed, via: r.via, counts: { fred: `${r.fredOk}/${FRED_SERIES.length}`, yahoo: r.yahooOk, alternativas: r.altOk, ocde: r.cliOk } };
}, ["hunter-raw-v10"], { revalidate: 15 * 60 });

export async function getHunterReading(budgetMs = 3000): Promise<{ reading: Reading & { feed: Feed }; pending: Promise<unknown> | null }> {
  const job = cachedRaw();
  const BACKUP = await loadBackup();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  // Lectura + evolución (qué ha cambiado esta semana y en las 8 anteriores).
  const read = (raw: Raw, live: boolean) => { const r = computeReading(raw, BREADTH, live); return { ...r, evolution: evolution(raw, BREADTH, r) }; };
  const backup = () => ({ ...read(BACKUP, false), feed: "backup" as Feed });
  try {
    const got = await Promise.race([job, timeout]);
    if (got) return { reading: { ...read(mergeRaw(got.raw, BACKUP), got.feed === "live"), feed: got.feed, via: got.via }, pending: null };
    return { reading: backup(), pending: job.catch(() => null) };
  } catch (e) {
    console.warn(`[hunter] usando copia de respaldo: ${e instanceof Error ? e.message : e}`);
    return { reading: backup(), pending: null };
  }
}

/** Estado de la última descarga guardada (para /api/hunter/status). */
export async function getFeedStatus() {
  try {
    const got = await cachedRaw();
    return { feed: got.feed, via: got.via, counts: got.counts, fetchedAt: got.raw.fetchedAt, spx: got.raw.yahoo["^GSPC"]?.at(-1) ?? null, calendario: got.raw.releases ?? {} };
  } catch (e) { return { feed: "backup", error: e instanceof Error ? e.message : String(e) }; }
}

/** Último día con la sesión de Nueva York cerrada (con el mercado abierto, el dato de hoy es provisional). */
function lastClosedSession(now = new Date()) {
  const ny = new Date(now.toLocaleString("en-US", { timeZone: "America/New_York" }));
  const today = `${ny.getFullYear()}-${String(ny.getMonth() + 1).padStart(2, "0")}-${String(ny.getDate()).padStart(2, "0")}`;
  // Se usan los días con fecha < al valor devuelto: tras el cierre entra hoy ("AAAA-MM-DDT" > "AAAA-MM-DD"); antes, no.
  return ny.getHours() * 60 + ny.getMinutes() >= 16 * 60 + 15 ? `${today}T` : today;
}

/**
 * Factores de conversión para la calculadora, con cierres oficiales del mismo día (nunca a media sesión:
 * el índice y el ETF no se cotizan en el mismo instante y el factor saldría desajustado).
 * QQQ → US100 y DIA → US30: índice ÷ ETF. GLD → XAUUSD: oro al contado = GLD ÷ onzas por acción.
 */
export async function getCalculatorRefs(budgetMs = 3000) {
  const job = cachedRaw();
  const BACKUP = await loadBackup();
  const timeout = new Promise<null>(resolve => setTimeout(() => resolve(null), budgetMs));
  let raw: Raw = BACKUP;
  try { raw = mergeRaw((await Promise.race([job, timeout]))?.raw ?? BACKUP, BACKUP); } catch { /* respaldo */ }
  const closed = lastClosedSession();
  const pair = (etf: string, index: string) => {
    const e = (raw.yahoo[etf] ?? []).filter(p => p.period < closed), i = new Map((raw.yahoo[index] ?? []).map(p => [p.period, p.value]));
    for (let k = e.length - 1; k >= 0; k--) { const v = i.get(e[k].period); if (v) return { date: e[k].period, etf: e[k].value, index: v, factor: v / e[k].value }; }
    return null;
  };
  const gld = (raw.yahoo.GLD ?? []).filter(p => p.period < closed).at(-1);
  const gold = gld ? { date: gld.period, etf: gld.value, index: gld.value / gldOunces(gld.period), factor: 1 / gldOunces(gld.period) } : null;
  return { QQQ: pair("QQQ", "^NDX"), DIA: pair("DIA", "^DJI"), GLD: gold, SPY: pair("SPY", "^GSPC") };
}
