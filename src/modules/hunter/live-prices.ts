import "server-only";
/**
 * Precio del momento desde ThetaData, a través del Weill Terminal (worker weill-terminal, entrypoint RPC «Precios»).
 * Solo se usa en Cloudflare (service binding TERMINAL); si no está o tarda, el radar sigue con Yahoo.
 */
import type { Point } from "./math";

// Símbolo del conector → serie del radar.
const MAP: Record<string, string> = { SPX: "^GSPC", NDX: "^NDX", VIX: "^VIX", SPY: "SPY", QQQ: "QQQ", XLY: "XLY", XLP: "XLP", XLF: "XLF" };
type Quote = { price?: unknown; ts?: unknown };
type Terminal = { precios(): Promise<{ at?: string; symbols?: Record<string, Quote> }> };

const nyDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York" }).format(d);

/** Precios en vivo por serie del radar ({ "^GSPC": { period, value } }), o null si no hay conector. */
export async function livePrices(budgetMs = 2500): Promise<Record<string, Point> | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const terminal = (getCloudflareContext().env as { TERMINAL?: Terminal }).TERMINAL;
    if (!terminal?.precios) return null;
    const res = await Promise.race([terminal.precios(), new Promise<null>(r => setTimeout(() => r(null), budgetMs))]);
    if (!res?.symbols) return null;
    const out: Record<string, Point> = {};
    for (const [sym, q] of Object.entries(res.symbols)) {
      const serie = MAP[sym], price = Number(q?.price), ts = Date.parse(String(q?.ts ?? res.at ?? ""));
      // Solo precios recientes (menos de 3 días) y válidos.
      if (!serie || !(price > 0) || !Number.isFinite(ts) || Date.now() - ts > 3 * 864e5) continue;
      out[serie] = { period: nyDate(new Date(ts)), value: price };
    }
    return Object.keys(out).length ? out : null;
  } catch { return null; }
}

/**
 * Pone el precio en vivo como dato de su día: sustituye el de hoy si ya existe o lo añade si es una sesión nueva.
 * Controles: (1) solo hay sesión nueva si el SPX la confirma (ni fin de semana ni festivo: con la bolsa cerrada
 * el SPX repite el último cierre); (2) se descarta un precio que se aleje demasiado del de Yahoo (dato erróneo o viejo).
 */
export function applyLive(series: Record<string, Point[]>, live: Record<string, Point>): number {
  const spx = live["^GSPC"], spxLast = series["^GSPC"]?.at(-1);
  const newSession = !!spx && !!spxLast && spx.period > spxLast.period
    && ![0, 6].includes(new Date(`${spx.period}T12:00:00Z`).getUTCDay()) && Math.abs(spx.value - spxLast.value) >= 0.01;
  let n = 0;
  for (const [serie, p] of Object.entries(live)) {
    const s = series[serie];
    if (!s?.length) continue;
    const last = s[s.length - 1];
    const maxDev = serie === "^VIX" ? 0.25 : 0.025;
    if (Math.abs(p.value / last.value - 1) > maxDev) { console.warn(`[hunter] precio en vivo descartado: ${serie} ${p.value} (${p.period}) frente a ${last.value} (${last.period})`); continue; }
    if (p.period === last.period) { s[s.length - 1] = p; n++; }
    else if (p.period > last.period && newSession && p.period === spx!.period) { s.push(p); n++; }
  }
  return n;
}
