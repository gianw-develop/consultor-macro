/**
 * Radar Cazador: convierte las series oficiales y de mercado en la lectura completa
 * (7 familias, régimen, veredicto, tarjetas). Puro y determinista: mismas series → misma lectura.
 */
import { INFO, type Info, type AgendaItem } from "./content";
import { FOMC_FALLBACK, buildAgenda, type Releases } from "./agenda";
import type { Evolution } from "./evolution";
import { at, change, delta, ema, fmt, last, monthEnd, ratio, roc, sma, tail, toMonthly, weekly, yoyMonthly, type Point } from "./math";

export type Raw = {
  fetchedAt: string;
  fred: Record<string, Point[]>;
  yahoo: Record<string, Point[]>;
  cli: { G7: Point[]; G20: Point[]; USA: Point[] };
  /** Próximas fechas de publicación (calendario de FRED), por clave de RELEASES. */
  releases?: Releases;
  /** Día en que se vio por primera vez cada dato mensual («fred:CPIAUCSL» / «cli:G7» → periodo → AAAA-MM-DD). */
  seen?: Record<string, Record<string, string>>;
};
export type Breadth = {
  asOf: string; peak: string;
  m7: number; rest: number; spx: number; ew: number; qqq: number; qqew: number; m7detail: [string, number][];
  dow: { peak: string; points: number; top: [string, number][]; median: number };
  pct50: number; pct50Min: number; pct50MinDate: string; pct50Weekly: number[];
  newhl: { d: string[]; h: number[]; l: number[] };
  /** % sobre la media de 50, diario (últimas 130 sesiones). */
  pct50Daily?: { d: string[]; v: number[] };
  /** Impulsos 20→90: [fecha del mínimo ≤22 %, fecha en que llega a 90 %]. */
  impulses?: [string, string][];
  /** Línea acumulada de nuevos máximos − mínimos frente a su media de 50 (CUM High Low, M20). */
  cum?: { above: boolean; since: string; d: string[]; line: number[]; ma: number[] };
  /** Quién toca su máximo o su mínimo de 1 año en las últimas 5 sesiones: [símbolo, % en 5 sesiones, es del Dow, peso en el S&P %]. */
  breaks?: { highs: [string, number, boolean, number?][]; lows: [string, number, boolean, number?][] };
  /** Amplitud ponderada por tamaño (capitalización) sobre el S&P 500. */
  weighted?: {
    /** Quién empuja el índice: [símbolo, puntos del S&P, peso %, variación %]. */
    since: { from: string; move: number; down: [string, number, number, number][]; up: [string, number, number, number][] };
    month: { from: string; move: number; down: [string, number, number, number][]; up: [string, number, number, number][] };
    belowN: number; belowW: number; belowTop: [string, number, number][];
    highsW: number; lowsW: number;
    /** Las 10 que más pesan: [símbolo, peso %, % desde su máximo de 1 año, bajo su media de 50, % sobre su mínimo de 1 año, % desde el techo del S&P]. */
    top: [string, number, number, boolean, number, number][];
    covered: number;
  };
};
export type CardTone = "bear" | "bull" | "warn" | "flat";
export type FamilyTone = "red" | "mixed" | "green" | "neutral";
export type Spark = { v: number[]; c: string };
export type Card = { id: string; title: string; now: string; prev: string; tone: CardTone; act: string; today: string; info: Info; spark?: Spark[]; ref?: number; /** Se calcula y vota, pero no se muestra en su paso (lenta para operar; vive en las fórmulas del paso 7). */ hidden?: boolean };
export type Family = { id: string; name: string; tone: FamilyTone; note: string; section: string };
/** Paso de una fórmula del método: cumplido o no, con el dato que lo explica. */
export type Step = { id: string; label: string; ok: boolean; detail: string; source: string };
export type Formulas = { buy: Step[]; buyFilter: Step; buyBoost: Step[]; sell: Step[]; confirm: Step };
export type LeadVote = { id: string; label: string; detail: string; source: string };
/** M03: fase del ciclo por el nivel del CLI del G7 frente a 100 y su dirección. */
export type Phase = { n: 1 | 2 | 3 | 4; name: string; level: number; state: string; favors: string; peak: boolean };
/** Termómetros que no votan: el líder de los chips (SOX) y el petróleo (alivio o presión para la inflación). */
export type Gauge = { id: string; title: string; now: string; state: string; tone: CardTone; text: string; /** Aguja: 0 = malo para la bolsa (izquierda), 1 = bueno (derecha). */ pos: number; ends: [string, string] };
export type Lead = {
  bear: LeadVote[]; bull: LeadVote[];
  /** Adelantados sin voto hoy (ni a favor ni en contra). */
  neutral: LeadVote[];
  price: "bear" | "bull" | "flat"; priceNote: string; side: "bear" | "bull" | null;
  /** Filtro del M20 (agosto de 2022): con la inflación subiendo y la Fed restrictiva, las señales alcistas no cuentan. */
  filter: { on: boolean; text: string };
  /** Rebote (o caída) del precio que los adelantados no acompañan: la zona para entrar a favor de la tesis. */
  against: string | null;
  /** Próxima reunión de la Fed y lo que descuenta el bono a 2 años. */
  fedNext: { date: string; text: string } | null;
  /** Lado de cada señal que vota (para «qué ha cambiado»). */
  sides: Record<string, { label: string; side: "bear" | "bull" | null }>;
  /** Termómetros (no votan): SOX y petróleo. */
  gauges: Gauge[];
};
export type RotationDay = { d: string; xlp: number; xlpCh: number; xly: number; xlyCh: number; ratio: number; ratioCh: number };
export type Rotation = { days: RotationDay[]; xlp5: number; xly5: number; ratio5: number; streak: number; ratioVsE20: number; alert: { tone: CardTone; title: string; text: string };
  /** Lujo y financiero frente a básico, base 100 hace 60 sesiones, y su distancia a la regla del −10 (ROC 5 semanal, M17). */
  pair: { d: string[]; xly: number[]; xlf: number[]; xly60: number; xlf60: number; xly5: number; xlf5: number; roc5: { xly: number; xlf: number }; reading: string; tone: CardTone } };
/** Adelantado: cómo está, hacia dónde va, si vota, cuándo salió y qué anticipa. */
export type Leader = { id: string; label: string; now: string; trend: "up" | "down" | "flat"; trendText: string; good: boolean | null; vote: "bull" | "bear" | null; alert: boolean; state: string; prev: string; last: string; next: string; anticipates: string; source: string };
/** Laboratorio: indicador en prueba (no vota), con su regla, lo que dio en el pasado y su estado de hoy. */
/** chart: la medida que dispara la alerta (unos 2 años) y su umbral; dist: cuánto le falta (fill 0 = lo más tranquilo del periodo, 1 = alerta). */
export type LabItem = { id: string; label: string; now: string; prev: string; alert: boolean; good: boolean | null; state: string; rule: string; history: string;
  chart?: { v: number[]; from: string; threshold: number; metric: string }; dist?: { fill: number; text: string } };
/** Antes del dato: qué esperar de la próxima publicación, con su acierto medido en datos pasados. */
export type Preview = { id: string; title: string; when: string; lean: CardTone; headline: string; detail: string[]; accuracy: string };
/** Gatillo del método: qué tiene que pasar para dar compra y lo lejos que está hoy. */
export type Trigger = { id: string; label: string; role: string; now: string; target: string; gap: number | null; unit: "%" | "pp" | ""; hit: boolean; fresh: boolean; text: string; source: string };

export type Reading = {
  asOf: string; fetchedAt: string; live: boolean;
  /** Techo del rango objetivo de la Fed (%). */
  fedRate: number;
  /** live: todo fresco · partial: datos oficiales frescos, algunos precios de respaldo · backup: copia guardada. */
  feed?: "live" | "partial" | "backup";
  /** Fuentes que respondieron en la última descarga. */
  via?: string[];
  regime: {
    name: string; toward: string | null; body: FamilyTone; x: number; y: number; trail: { d: string; x: number; y: number }[];
    /** Siguiente paso del orden de la M08 y qué tiene que pasar para darlo. */
    next: { name: string; condition: string; now: string };
    /** Cambios de cuadrante confirmados (2 meses) en la estela: forward = sigue el orden del ciclo. */
    shifts: { d: string; from: string; to: string; forward: boolean }[];
    /** Cuadrante del último mes si aún no está confirmado. */
    pending: string | null;
    /** Fechas importantes, de la más reciente a la más antigua. */
    events: { d: string; text: string; kind: "fwd" | "back" | "pending" | "cpi" | "cli" }[];
  };
  families: Family[];
  verdict: { label: string; tone: CardTone; sub: string | null; red: number; mixed: number; green: number; neutral: number };
  /** M04: los indicadores adelantados, uno a uno, y el precio como confirmación. Con 3 o más alineados se actúa. */
  lead: Lead;
  phase: Phase;
  /** Lo que está a punto de cambiar: gatillos de compra del método, con su distancia. */
  watch: Trigger[];
  /** Panel de adelantados, en el orden del M01. */
  leaders: Leader[];
  /** Antes del dato: estimaciones de las próximas publicaciones. */
  previews: Preview[];
  /** Laboratorio: adelantados nuevos en prueba, sin voto. */
  lab: LabItem[];
  /** Capitulación (posible rebote): índice estirado bajo su EMA 50 y señales de venta forzada. Informativo, no vota. */
  capitulation: { active: boolean; stretch: number; signals: string[]; text: string };
  sentences: string[];
  fed: { label: string; text: string };
  /** p3c: coincidentes con tarjeta (empleo, M04). */
  cards: Record<"p2" | "p3" | "p3c" | "p4" | "p6", Card[]>;
  formulas: Formulas;
  /** Qué ha cambiado en la última semana y línea de evidencia (se añade en sources.ts). */
  evolution?: Evolution;
  coincident: { label: string; value: string; note: string }[];
  /** Atrasados: confirman después del giro. */
  lagging: { label: string; value: string; note: string }[];
  sectors: { sym: string; name: string; d1: number; w1: number; m1: number; m3: number; peak: number; kind: "cyclical" | "defensive" | null;
    /** Cierre de hoy, de la semana pasada (viernes) y del mes pasado (último día). */ price: number; fri: { d: string; v: number } | null; mon: { d: string; v: number } | null;
    /** Rastro de las últimas 5 semanas: cambio de cada semana (cierre a cierre del viernes). */ weeks: { d: string; ch: number }[] }[];
  /** Seguimiento diario de la rotación: XLP (defensivo), XLY (lujo) y XLY/XLP, sesión a sesión. */
  rotation: Rotation;
  breadth: Breadth;
  agenda: AgendaItem[];
  answers: Record<string, { pill: string; tone: CardTone; text: string }>;
  takes: Record<string, string>;
  ticker: { label: string; value: string; change: number | null }[];
};

const TONE_COLOR: Record<CardTone, string> = { bear: "--bear", bull: "--bull", warn: "--warn", flat: "--flat" };
const famTone = (t: CardTone): FamilyTone => t === "bear" ? "red" : t === "bull" ? "green" : t === "warn" ? "mixed" : "neutral";

const SECTORS: [string, string][] = [["XLK", "Tecnología"], ["XLC", "Comunicaciones"], ["XLY", "Consumo discrecional (lujo)"], ["XLF", "Financiero"], ["XLI", "Industrial"], ["XLB", "Materiales"], ["XLE", "Energía"], ["XLRE", "Inmobiliario"], ["XLP", "Consumo básico"], ["XLV", "Salud"], ["XLU", "Electricidad y agua"]];
// Diapositivas de las M12 y M13: cíclicos XLK, XLC, XLF, XLY, XLI y XLB; defensivos XLU, XLP y XLV.
// La rotación se lee con XLY/XLP (lujo frente a consumo básico): así aparece en las capturas de las M12, M15 y M17;
// el «XLI» del audio es un error de transcripción (la «i griega» se oye como «i»).
const CYCLICAL = ["XLK", "XLC", "XLF", "XLY", "XLI", "XLB"], DEFENSIVE = ["XLU", "XLP", "XLV"];

const month = (p?: string) => p ? new Date(p.slice(0, 7) + "-15T00:00:00Z").toLocaleDateString("es-ES", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "") : "";
const day = (p?: string) => p ? new Date(p + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "") : "";
const values = (p: Point[]) => p.map(x => Math.round(x.value * 10000) / 10000);

export function computeReading(raw: Raw, breadth: Breadth, live: boolean): Reading {
  const F = (k: string) => raw.fred[k] ?? [], Y = (k: string) => raw.yahoo[k] ?? [];
  const spxD = Y("^GSPC"), asOf = last(spxD)?.period ?? raw.fetchedAt.slice(0, 10);
  const today = raw.fetchedAt.slice(0, 10);
  const nx = (word: string, fallback: string) => { const w = agenda.find(a => a.title.toLowerCase().includes(word))?.when.split(" · ")[0]; return w ? `próximo dato: ${w.toLowerCase()}` : fallback; };
  // Próximo dato: la fecha oficial (agenda, calendario de FRED) o, si aún no está publicada, la habitual de ese dato.
  // months: cuántos meses después del mes del último dato sale el siguiente; day: día habitual de publicación.
  const USUAL: Record<string, { re: RegExp; months: number; day: number }> = {
    pce: { re: /^PCE/, months: 2, day: 28 }, cpi: { re: /^IPC/, months: 2, day: 13 }, permit: { re: /^Permisos/, months: 2, day: 18 },
    retail: { re: /^Ventas minoristas/, months: 2, day: 16 }, capgoods: { re: /^Pedidos/, months: 2, day: 26 }, m1: { re: /^M1/, months: 2, day: 24 },
    mich: { re: /^Confianza/, months: 1, day: 24 }, cli: { re: /CLI/, months: 2, day: 10 }, nfp: { re: /^Empleo/, months: 2, day: 6 },
    trucks: { re: /^Camiones/, months: 2, day: 5 }, gdp: { re: /^PIB/, months: 4, day: 28 },
  };
  const nextRel = (key: string, lastPeriod?: string) => {
    const u = USUAL[key];
    const official = u && agenda.find(a => u.re.test(a.title))?.when.split(" · ")[0];
    if (official) return `próximo dato: ${official.replace(/^Hacia el /, "hacia el ").toLowerCase()}`;
    if (!u || !lastPeriod) return "";
    const y = Number(lastPeriod.slice(0, 4)), m = Number(lastPeriod.slice(5, 7)) - 1;
    const d = new Date(Date.UTC(y, m + u.months, u.day));
    const f = d.toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
    // Si ya pasó la fecha habitual y el dato no ha llegado, no se salta al mes siguiente: está pendiente.
    return d.toISOString().slice(0, 10) < today ? `próximo dato: en estos días (se esperaba hacia el ${f})` : `próximo dato: hacia el ${f} (aprox.)`;
  };

  // ── Inflación ───────────────────────────────────────────────
  const pceY = yoyMonthly(F("PCEPI")), pceE = ema(pceY, 10), pceCY = yoyMonthly(F("PCEPILFE"));
  const cpiY = yoyMonthly(F("CPIAUCNS")), cpiE = ema(cpiY, 10), sticky = toMonthly(F("CORESTICKM159SFRBATL"));
  const pceNow = last(pceY)?.value ?? NaN, pcePrev = last(pceY, 2)?.value ?? NaN, pceEma = last(pceE)?.value ?? NaN;
  const cpiNow = last(cpiY)?.value ?? NaN, cpiEma = last(cpiE)?.value ?? NaN, cpiPrev = last(cpiY, 2)?.value ?? NaN;
  const cpiMax12 = Math.max(...tail(cpiY, 12).map(p => p.value));
  const stNow = last(sticky)?.value ?? NaN, stPrev = last(sticky, 2)?.value ?? NaN;
  const pceAbove = pceNow > pceEma, pceRising = pceNow > pcePrev;
  // M20: la inflación se lee con el IPC interanual frente a su EMA de 10 meses.
  const cpiAbove = cpiNow > cpiEma, cpiRising = cpiNow > cpiPrev;
  const inflationTone: CardTone = cpiAbove ? (cpiRising ? "bear" : "warn") : "bull";
  const pceTone: CardTone = pceAbove ? (pceRising ? "bear" : "warn") : "bull";
  let accel = 0; for (let i = 1; i <= 6; i++) { const a = last(pceY, i), b = last(pceY, i + 1); if (a && b && a.value > b.value) accel++; else break; }

  // ── Bonos y Fed ─────────────────────────────────────────────
  const y2 = F("DGS2"), fed = F("DFEDTARU"), curve = F("T10Y2Y");
  const y2Now = last(y2)?.value ?? NaN, fedNow = last(fed)?.value ?? NaN, gap = y2Now - fedNow;
  // Último cambio del tipo de la Fed: desde cuándo está y en qué estaba antes.
  const fedChange = (() => { for (let i = fed.length - 1; i > 0; i--) if (fed[i].value !== fed[i - 1].value) return { d: fed[i].period, before: fed[i - 1].value }; return null; })();
  /** Fecha del dato k-ésimo empezando por el final (1 = el último). */
  const pm = (sr: Point[], k = 1) => month(sr[sr.length - k]?.period), pdy = (sr: Point[], k = 1) => day(sr[sr.length - k]?.period);
  const y2d3 = delta(y2, 63), curveNow = last(curve)?.value ?? NaN, curve3 = curve[curve.length - 64]?.value ?? NaN;
  // M07 y M13: el 2 años se adelanta a la Fed; la curva tocando 0 es la alerta estructural.
  let bondPts = 0; if ((y2d3 ?? 0) > 0.25 || gap > 0.25) bondPts++; if (curveNow <= 0.1) bondPts++;
  const bondsTone: CardTone = bondPts >= 2 ? "bear" : bondPts === 1 ? "warn" : (y2d3 ?? 0) < -0.25 && curveNow > 0 ? "bull" : "flat";

  // ── Crecimiento ─────────────────────────────────────────────
  const g7 = raw.cli.G7, g20 = raw.cli.G20, us = raw.cli.USA;
  const g7d = delta(g7, 1) ?? 0, g20d = delta(g20, 1) ?? 0, usd = delta(us, 1) ?? 0;
  // M03: se cuenta el giro. Cambios de menos de 0,01 (invisibles con 2 decimales) son «plano»: primer mes sin crecer = alerta.
  const FLAT = 0.01, dir = (d: number) => d > FLAT ? 1 : d < -FLAT ? -1 : 0;
  const g7s = dir(g7d), uss = dir(usd);
  const g7prev = dir((g7[g7.length - 2]?.value ?? NaN) - (g7[g7.length - 3]?.value ?? NaN));
  // M02: crecimiento semestral del M1 real; por debajo de 0 es alerta.
  const m1 = toMonthly(F("M1REAL")), m1s = change(m1, 6), m1sPrev = (() => { const a = m1[m1.length - 2], b = m1[m1.length - 8]; return a && b ? (a.value / b.value - 1) * 100 : null; })();
  let g20down = 0; for (let i = 1; i <= 12; i++) { const a = last(g20, i), b = last(g20, i + 1); if (a && b && a.value < b.value) g20down++; else break; }
  const claims = F("IC4WSA"), clNow = last(claims)?.value ?? NaN, clMin = Math.min(...tail(claims, 52).map(p => p.value));
  let clUp = 0; for (let i = 1; i <= 8; i++) { const a = last(claims, i), b = last(claims, i + 1); if (a && b && a.value > b.value) clUp++; else break; }
  const permit = toMonthly(F("PERMIT")), permitYoY = last(yoyMonthly(permit))?.value ?? NaN, permitM = change(permit, 1);
  const mich = toMonthly(F("UMCSENT")), michNow = last(mich)?.value ?? NaN;
  const capY = yoyMonthly(F("NEWORDER")), capNow = last(capY)?.value ?? NaN;
  // M02 · M04: ventas minoristas reales (deflactadas con el IPC), pilar adelantado de Gregory.
  const retailR = ratio(toMonthly(F("RSAFS")), toMonthly(F("CPIAUCSL"))), retailY = change(retailR, 12) ?? NaN, retail3 = change(retailR, 3) ?? NaN;
  const retailTone: CardTone = retailY < 0 ? "bear" : retailY > 0 && retail3 > 0 ? "bull" : "warn";
  // M04: el NFP es coincidente; se lee la forma de la serie (media de 3 meses) durante meses, junto al CLI.
  const nfpM = toMonthly(F("PAYEMS"));
  const nextMonth = (a: string, b: string) => { const [y, m] = a.split("-").map(Number); return b === `${m === 12 ? y + 1 : y}-${String(m === 12 ? 1 : m + 1).padStart(2, "0")}`; };
  const nfpCh: Point[] = nfpM.slice(1).flatMap((p, i) => nextMonth(nfpM[i].period, p.period) ? [{ period: p.period, value: (p.value - nfpM[i].value) * 1000 }] : []);
  const nfp3: Point[] = nfpCh.slice(2).map((p, i) => ({ period: p.period, value: (p.value + nfpCh[i + 1].value + nfpCh[i].value) / 3 }));
  const nfpNow = last(nfpCh)?.value ?? NaN, nfp3Now = last(nfp3)?.value ?? NaN;
  let nfpFade = 0; for (let i = 1; i <= 6; i++) { const a = last(nfp3, i), b = last(nfp3, i + 1); if (a && b && a.value < b.value) nfpFade++; else break; }
  const nfpWeak = nfpNow < 0 || nfp3Now < 50_000;
  const nfpTone: CardTone = nfp3Now < 0 ? "bear" : nfpWeak || nfpFade >= 3 ? "warn" : "bull";
  let negatives = 0; if (nfpTone !== "bull") negatives++; if (g20d < 0) negatives++; if (clUp >= 3 || clNow > clMin * 1.15) negatives++; if (permitYoY < -5) negatives++; if (michNow < 55) negatives++; if ((m1s ?? 0) < 0) negatives++;
  const growthTone: CardTone = g7s < 0 && negatives >= 2 ? "bear" : g7s > 0 && negatives <= 1 ? "bull" : "warn";

  // ── Sectores ────────────────────────────────────────────────
  const close = (s: string) => Y(s);
  const xlyxlp = ratio(close("XLY"), close("XLP")), e50 = ema(xlyxlp, 50), e200 = ema(xlyxlp, 200);
  const rNow = last(xlyxlp)?.value ?? NaN, r50 = last(e50)?.value ?? NaN, r200 = last(e200)?.value ?? NaN;
  const r12 = change(xlyxlp, 252);
  const wk = (a: string) => weekly(ratio(close(a), close("XLP"))), rocI = roc(wk("XLY"), 5), rocF = roc(wk("XLF"), 5);
  const minI = Math.min(...tail(rocI, 8).map(p => p.value)), minF = Math.min(...tail(rocF, 8).map(p => p.value));
  const minIDate = tail(rocI, 8).find(p => p.value === minI)?.period;
  const total = (last(rocI)?.value ?? 0) <= -10 && (last(rocF)?.value ?? 0) <= -10, partial = minI <= -10 || minF <= -10;
  const roc12 = roc(monthEnd(ratio(close("XLY"), close("XLP"))), 12), roc12Now = last(roc12)?.value ?? NaN;
  const r3 = (s: string) => change(close(s), 63) ?? 0, defAvg = DEFENSIVE.reduce((a, s) => a + r3(s), 0) / DEFENSIVE.length;
  const herd = CYCLICAL.filter(s => r3(s) > defAvg).length;
  const fromMax = (p: Point[]) => { const m = Math.max(...tail(p, 252).map(x => x.value)); return ((last(p)?.value ?? NaN) / m - 1) * 100; };
  // M18: sectores en tendencia alcista (cierre mensual sobre su media de 10 meses); impulso = de ≤2 a >6.
  const secTrend = (k: number) => SECTORS.filter(([sym]) => { const m = monthEnd(close(sym)); const sm = sma(m, 10); const a = m[m.length - 1 - k], b = sm[sm.length - 1 - k]; return a && b && a.value > b.value; }).length;
  const secNow = secTrend(0), secHist = Array.from({ length: 12 }, (_, k) => secTrend(11 - k));
  const secLowIdx = secHist.findIndex(v => v <= 2), secImpulse = secLowIdx >= 0 && secHist.slice(secLowIdx + 1, secLowIdx + 7).some(v => v > 6);
  let secNeg = 0; if (rNow < r50 && rNow < r200) secNeg++; if (roc12Now < 0) secNeg++; if (herd <= 2) secNeg++; if (total) secNeg += 2;
  const sectorsTone: CardTone = secNeg >= 2 ? "bear" : rNow > r50 && rNow > r200 && roc12Now > 0 ? "bull" : "warn";

  // ── Precio ──────────────────────────────────────────────────
  const s50 = last(ema(spxD, 50))?.value ?? NaN, s200 = last(ema(spxD, 200))?.value ?? NaN, sNow = last(spxD)?.value ?? NaN;
  const spxMax = Math.max(...tail(spxD, 252).map(p => p.value)), spxMaxDate = tail(spxD, 252).find(p => p.value === spxMax)?.period;
  const sox = close("^SOX"), soxNow = last(sox)?.value ?? NaN;
  const oilNow0 = last(close("CL=F"))?.value ?? NaN, oilE500 = last(ema(close("CL=F"), 50))?.value ?? NaN, oil1m0 = change(close("CL=F"), 21) ?? 0;
  const sWeek = change(weekly(spxD), 1);
  // Precio frente a sus dos medias: en contra solo si está bajo las dos; entre ellas es transición, no voto.
  const medias = (v: number, m50: number, m200: number) => v < m50 && v < m200 ? { tone: "bear" as CardTone, text: "Por debajo de las dos medias", short: "bajo EMA 50 y 200" }
    : v > m50 && v > m200 ? { tone: "bull" as CardTone, text: "Por encima de sus dos medias", short: "sobre sus medias" }
    : v > m50 ? { tone: "warn" as CardTone, text: "Entre medias: sobre la EMA 50 y bajo la EMA 200", short: "entre medias (bajo EMA 200)" }
    : { tone: "warn" as CardTone, text: "Entre medias: bajo la EMA 50 y sobre la EMA 200", short: "entre medias (bajo EMA 50)" };
  const spxM = medias(sNow, s50, s200);
  const priceTone: CardTone = spxM.tone;

  // ── Amplitud y sentimiento ──────────────────────────────────
  const lowsNow = last(breadth.newhl.l) ?? 0;
  const cumUp = breadth.cum ? breadth.cum.above : null;
  const breadthTone: CardTone = breadth.pct50 < 30 || lowsNow > 100 || (cumUp === false && breadth.pct50 < 45) ? "bear" : breadth.pct50 >= 55 && lowsNow < 30 && breadth.ew > 0 && cumUp !== false ? "bull" : breadth.pct50 >= 45 ? "flat" : "warn";
  const impulse = breadth.impulses?.at(-1), impulseRecent = !!impulse && (Date.parse(today) - Date.parse(impulse[1])) / 864e5 <= 365;
  const vix = close("^VIX"), vixNow = last(vix)?.value ?? NaN, vixMax = Math.max(...tail(vix, 22).map(p => p.value));
  const sentTone: CardTone = vixNow > 30 ? "warn" : "flat";

  // ── Familias y régimen ──────────────────────────────────────
  const families: Family[] = [
    { id: "inflation", name: "Inflación", tone: famTone(inflationTone), note: cpiAbove ? (cpiRising ? "IPC sobre su EMA 10 y subiendo" : "IPC sobre su EMA 10, frenando") : "IPC bajo su EMA 10", section: "p2" },
    { id: "growth", name: "Crecimiento", tone: famTone(growthTone), note: g7s > 0 ? (g20d < 0 || uss < 0 ? "G7 sube; otros adelantados giran" : "CLI G7 al alza") : g7s === 0 ? "CLI G7 plano: primer mes sin crecer" : "CLI G7 girando a la baja", section: "p3" },
    { id: "bonds", name: "Bonos y Fed", tone: famTone(bondsTone), note: gap > 0.25 ? "descuenta subidas" : gap < -0.25 ? "descuenta bajadas" : "sin presión clara", section: "p2" },
    { id: "sectors", name: "Sectores", tone: famTone(sectorsTone), note: sectorsTone === "bear" ? "lidera lo defensivo" : sectorsTone === "bull" ? "lideran los cíclicos" : "rotación mixta", section: "p4" },
    { id: "price", name: "Precio", tone: famTone(priceTone), note: spxM.short, section: "p6" },
    { id: "breadth", name: "Amplitud", tone: famTone(breadthTone), note: cumUp === false ? "máximos − mínimos se deterioran" : breadth.ew > 0 && breadth.spx < 0 ? "la mayoría aguanta; caen los grandes" : breadthTone === "bear" ? "se rompe por dentro" : "participación media", section: "p5" },
    { id: "sentiment", name: "Sentimiento", tone: famTone(sentTone), note: vixNow > 30 ? "miedo alto" : vixMax > 30 ? "miedo sin capitulación" : "sin miedo extremo", section: "p6" },
  ];
  const count = (t: FamilyTone) => families.filter(f => f.tone === t).length;
  const red = count("red"), mixed = count("mixed"), green = count("green"), neutral = count("neutral");
  const growthRed = families[1].tone === "red", growthGreen = families[1].tone === "green";
  let verdict = red >= 5 && growthRed ? { label: "Tendencia bajista confirmada", tone: "bear" as CardTone, sub: null }
    : red >= 4 ? { label: "Sesgo bajista", tone: "bear" as CardTone, sub: "Sin confirmar" }
    : green >= 5 && growthGreen ? { label: "Tendencia alcista confirmada", tone: "bull" as CardTone, sub: null }
    : green >= 4 ? { label: "Sesgo alcista", tone: "bull" as CardTone, sub: "Sin confirmar" }
    : { label: "Sin tendencia clara", tone: "flat" as CardTone, sub: null };

  // Eje de crecimiento: CLI G7 (cambio en 3 meses). Eje de inflación: IPC interanual menos su EMA 10.
  const cpiByMonth = new Map(cpiY.map((p, i) => [p.period, p.value - cpiE[i].value]));
  const fullTrail = g7.slice(3).flatMap((p, i) => { const yv = cpiByMonth.get(p.period); return yv === undefined ? [] : [{ d: p.period, x: p.value - g7[i].value, y: yv }]; });
  const trail = fullTrail.slice(-12);
  const cur = last(trail) ?? { d: "", x: 0, y: 0 }, prevT = trail[trail.length - 4] ?? cur;
  const regimeName = (x: number, y: number) => x >= 0 ? (y >= 0 ? "Boom inflacionario" : "Boom desinflacionario") : (y >= 0 ? "Estanflación" : "Crisis deflacionaria");
  // M20: un cambio de cuadrante solo se confirma con 2 meses seguidos; con uno es «posible cambio».
  const qs = fullTrail.map(p => regimeName(p.x, p.y));
  let confirmed = qs[0] ?? regimeName(cur.x, cur.y);
  const confirmedShifts: { d: string; from: string; to: string }[] = [];
  for (let i = 1; i < qs.length; i++) if (qs[i] !== confirmed && qs[i - 1] === qs[i]) { confirmedShifts.push({ d: fullTrail[i - 1].d, from: confirmed, to: qs[i] }); confirmed = qs[i]; }
  const pending = qs.length && qs[qs.length - 1] !== confirmed ? qs[qs.length - 1] : null;
  const name = confirmed;
  const dx = cur.x - prevT.x, dy = cur.y - prevT.y;
  const toward = pending ?? (Math.abs(dx) + Math.abs(dy) < 0.05 ? null : regimeName(cur.x + dx * 3, cur.y + dy * 3) === name ? null : regimeName(cur.x + dx * 3, cur.y + dy * 3));
  // M08: boom desinflacionario → boom inflacionario → estanflación → recesión deflacionaria → nuevo boom desinflacionario.
  const CYCLE = ["Boom desinflacionario", "Boom inflacionario", "Estanflación", "Crisis deflacionaria"];
  const nextName = CYCLE[(CYCLE.indexOf(name) + 1) % 4];
  const g7m = delta(g7, 1) ?? 0;
  const NEXT: Record<string, [string, string]> = {
    "Boom inflacionario": ["el CLI del G7 empieza a caer (y con él el PIB) mientras la inflación sigue alta", `CLI del G7 ${g7s > 0 ? "todavía sube" : g7s === 0 ? "se ha frenado: plano, primer mes sin crecer," : "ya cae"} ${fmt(g7m, 3, { sign: true })} en el mes · IPC ${fmt(cpiNow, 2, { unit: " %" })}, ${cpiAbove ? "sobre" : "bajo"} su EMA 10`],
    "Estanflación": ["la inflación baja de su EMA 10 con el crecimiento todavía débil", `IPC ${fmt(cpiNow, 2, { unit: " %" })} frente a su EMA 10 ${fmt(cpiEma, 2, { unit: " %" })} · CLI del G7 ${fmt(g7m, 2, { sign: true })} en el mes`],
    "Crisis deflacionaria": ["el CLI del G7 vuelve a subir con la inflación contenida", `CLI del G7 ${fmt(g7m, 2, { sign: true })} en el mes · IPC ${cpiAbove ? "sobre" : "bajo"} su EMA 10`],
    "Boom desinflacionario": ["la inflación vuelve a subir sobre su EMA 10 con el crecimiento fuerte", `IPC ${fmt(cpiNow, 2, { unit: " %" })} frente a su EMA 10 ${fmt(cpiEma, 2, { unit: " %" })} · CLI del G7 ${fmt(g7m, 2, { sign: true })}`],
  };
  const since = trail[0]?.d ?? "";
  const shifts = confirmedShifts.filter(s => s.d >= since).map(s => ({ ...s, forward: CYCLE[(CYCLE.indexOf(s.from) + 1) % 4] === s.to }));
  // Fechas importantes de la estela: cambios de cuadrante, posible cambio, pico del IPC y giros del CLI del G7.
  const events: { d: string; text: string; kind: "fwd" | "back" | "pending" | "cpi" | "cli" }[] = shifts.map(s => ({ d: s.d, text: `${s.from} → ${s.to} (${s.forward ? "sigue el orden del ciclo" : "retroceso o salto"}; confirmado con 2 meses)`, kind: s.forward ? "fwd" as const : "back" as const }));
  if (pending) events.push({ d: cur.d, text: `Posible cambio a ${pending}: falta confirmarlo con el dato del mes que viene`, kind: "pending" });
  const cpiWin = cpiY.filter(p => p.period >= since), cpiTop = cpiWin.reduce<Point | null>((m, p) => !m || p.value > m.value ? p : m, null);
  if (cpiTop && cpiTop.period !== last(cpiY)?.period) events.push({ d: cpiTop.period, text: `Pico del IPC: ${fmt(cpiTop.value, 2, { unit: " %" })}`, kind: "cpi" });
  const g7w = g7.filter(p => p.period >= since);
  for (let i = 2; i < g7w.length; i++) { const a = dir(g7w[i - 1].value - g7w[i - 2].value), b = dir(g7w[i].value - g7w[i - 1].value); if (a !== b && (b !== 0 || a > 0)) events.push({ d: g7w[i].period, text: b > 0 ? `El CLI del G7 gira al alza (${fmt(g7w[i].value, 2)})` : b < 0 ? `El CLI del G7 gira a la baja (${fmt(g7w[i].value, 2)})` : `El CLI del G7 deja de crecer: plano en ${fmt(g7w[i].value, 2)}`, kind: "cli" }); }
  events.sort((a, b) => b.d.localeCompare(a.d));
  const body: FamilyTone = name === "Boom desinflacionario" ? "green" : name === "Crisis deflacionaria" ? "red" : name === "Estanflación" ? "red" : "mixed";

  // ── Frases ──────────────────────────────────────────────────
  const fedLine = gap > 0.25 ? "el mercado espera más subidas de tipos" : gap < -0.25 ? "el mercado espera bajadas de tipos" : "el mercado no espera grandes cambios de la Fed";

  const agenda = buildAgenda(raw.releases, { clNow, clUp, cpiNow, cpiEma, cpiMax12, pceNow, pceEma, gap, michNow, permitYoY, cliLast: last(g7)?.period }, today, 8, Date.parse(raw.fetchedAt));

  // ── Tarjetas ────────────────────────────────────────────────
  const sp = (p: Point[], c: string): Spark => ({ v: values(p), c });
  const fedSpark = weekly(fed).slice(-26), y2Spark = weekly(y2).slice(-26);
  // Diario: XLY y XLP por separado y XLF/XLP, con ayer, 5 sesiones y minigráfico de 30 sesiones.
  const dailyCards = (): Card[] => {
    const xlyS = close("XLY"), xlpS = close("XLP"), xlfS = close("XLF");
    const pct = (s: Point[], n: number) => { const a = s[s.length - 1]?.value, b = s[s.length - 1 - n]?.value; return a && b ? (a / b - 1) * 100 : 0; };
    const xlfM = new Map(xlfS.map(p => [p.period, p.value]));
    const fp: Point[] = xlpS.filter(p => xlfM.has(p.period)).map(p => ({ period: p.period, value: xlfM.get(p.period)! / p.value }));
    const y = (s: Point[], d = 2) => `ayer ${fmt(s[s.length - 2]?.value, d)} · hoy ${fmt(pct(s, 1), 1, { sign: true, unit: " %" })}`;
    const xly5 = pct(xlyS, 5), xlp5 = pct(xlpS, 5), f5 = pct(fp, 5);
    const xlyT: CardTone = xly5 <= -1 ? "bear" : xly5 >= 1 ? "bull" : "flat", xlpT: CardTone = xlp5 >= 1 ? "bear" : xlp5 <= -1 ? "bull" : "flat", fT: CardTone = f5 <= -2 ? "bear" : f5 >= 2 ? "bull" : "flat";
    return [
      { id: "xly", title: "XLY · lujo (diario)", now: fmt(last(xlyS)?.value, 2), prev: y(xlyS), tone: xlyT, act: "Diario", today: `${fmt(xly5, 1, { sign: true, unit: " %" })} en 5 sesiones. ${xly5 <= -1 ? "Sale dinero del consumo de lujo: se enfría el apetito por el riesgo." : xly5 >= 1 ? "Entra dinero en el lujo: vuelve el apetito por el riesgo." : "Sin movimiento claro esta semana."}`, info: INFO.xly, spark: [sp(tail(xlyS, 30), TONE_COLOR[xlyT])] },
      { id: "xlp", title: "XLP · básico (diario)", now: fmt(last(xlpS)?.value, 2), prev: y(xlpS), tone: xlpT, act: "Diario", today: `${fmt(xlp5, 1, { sign: true, unit: " %" })} en 5 sesiones. ${xlp5 >= 1 ? "El dinero se refugia en lo básico: mala señal para la bolsa." : xlp5 <= -1 && xly5 <= -1 ? "Cae también el refugio: se vende de todo, no es falta de miedo." : xlp5 <= -1 ? "Sale dinero del refugio hacia el riesgo." : "Sin movimiento claro esta semana."}`, info: INFO.xlp, spark: [sp(tail(xlpS, 30), TONE_COLOR[xlpT])] },
      { id: "xlfxlp", title: "XLF/XLP · financiero frente a básico (diario)", now: fmt(last(fp)?.value, 3), prev: y(fp, 3), tone: fT, act: "Diario", today: `${fmt(f5, 1, { sign: true, unit: " %" })} en 5 sesiones. ${f5 <= -2 ? "Los bancos pierden contra lo básico: refuerza la rotación defensiva." : f5 >= 2 ? "Los bancos ganan a lo básico: el crédito y el ciclo acompañan." : "Sin rotación clara de los bancos."}`, info: INFO.xlfxlp, spark: [sp(tail(fp, 30), TONE_COLOR[fT])] },
    ];
  };
  const cards: Reading["cards"] = {
    p2: [
      { id: "pce", title: "PCE · inflación favorita de la Fed", now: fmt(pceNow, 2, { unit: " %" }), prev: `${pm(pceY)} · antes ${fmt(pcePrev, 2, { unit: " %" })} (${pm(pceY, 2)})`, tone: pceTone, act: `Mensual · ${nextRel("pce", last(pceY)?.period)}`, today: `${pceRising ? `Acelera${accel >= 2 ? ` por ${accel === 2 ? "segundo" : accel === 3 ? "tercer" : "cuarto"} mes seguido` : ""}` : "Frena"} y está ${pceAbove ? "por encima" : "por debajo"} de su media de 10 meses (${fmt(pceEma, 2, { unit: " %" })}).`, info: INFO.pce, spark: [sp(tail(pceY, 13), TONE_COLOR[pceTone])] },
      { id: "pcecore", title: "PCE subyacente", now: fmt(last(pceCY)?.value, 2, { unit: " %" }), prev: `${pm(pceCY)} · antes ${fmt(last(pceCY, 2)?.value, 2, { unit: " %" })} (${pm(pceCY, 2)})`, tone: (last(pceCY)?.value ?? 0) > (last(pceCY, 2)?.value ?? 0) ? "bear" : "warn", act: `Mensual · ${nextRel("pce", last(pceCY)?.period)}`, today: (last(pceCY)?.value ?? 0) > (last(pceCY, 2)?.value ?? 0) ? "Sin energía ni alimentos también acelera: la subida no es solo por el petróleo." : "La inflación de fondo se modera.", info: INFO.pcecore, spark: [sp(tail(pceCY, 13), "--bear")] },
      { id: "sticky", title: "Sticky CPI · inflación pegajosa", now: fmt(stNow, 2, { unit: " %" }), prev: `${pm(sticky)} · antes ${fmt(stPrev, 2, { unit: " %" })} (${pm(sticky, 2)})`, tone: stNow > stPrev ? "bear" : "warn", act: `Mensual · junto al IPC · ${nextRel("cpi", last(sticky)?.period)}`, today: stNow - stPrev > 0.15 ? "Salta en un solo mes: la inflación se está incrustando." : stNow > stPrev ? "Sube poco a poco." : "Se modera: buena señal para la Fed.", info: INFO.sticky, spark: [sp(tail(sticky, 13), "--bear")] },
      { id: "cpi", title: "IPC frente a su EMA 10", now: fmt(cpiNow, 2, { unit: " %" }), prev: `media ${fmt(cpiEma, 2, { unit: " %" })}`, tone: cpiNow > cpiEma ? "bear" : "bull", act: `Mensual · ${nextRel("cpi", last(cpiY)?.period)}`, today: `${cpiNow > cpiEma ? "Por encima" : "Por debajo"} de su media (línea discontinua). El máximo de los últimos 12 meses, ${fmt(cpiMax12, 2, { unit: " %" })}, es el nivel que no debe romper.`, info: INFO.cpi, spark: [sp(tail(cpiY, 13), "--bear"), sp(tail(cpiE, 13), "--muted")] },
      { id: "oil", title: "Petróleo WTI · el canal de la energía", now: `${fmt(oilNow0, 1)} $`, prev: `media de 50 ${fmt(oilE500, 1)} $`, tone: oilNow0 < oilE500 && oil1m0 < 0 ? "bull" : oilNow0 > oilE500 && oil1m0 > 0 ? "bear" : "flat", act: "Diario · termómetro, no vota", today: oilNow0 < oilE500 && oil1m0 < 0 ? `Baja (${fmt(oil1m0, 1, { sign: true, unit: " %" })} en un mes): alivia la inflación y la presión sobre la Fed.` : oilNow0 > oilE500 && oil1m0 > 0 ? `Sube (${fmt(oil1m0, 1, { sign: true, unit: " %" })} en un mes): aviva la inflación.` : `Sin dirección clara (${fmt(oil1m0, 1, { sign: true, unit: " %" })} en un mes).`, info: INFO.oil, spark: [sp(weekly(close("CL=F")).slice(-52), "--warn"), sp(weekly(ema(close("CL=F"), 50)).slice(-52), "--muted")] },
      { id: "y2", title: "Bono a 2 años frente a la Fed", now: fmt(y2Now, 2, { unit: " %" }), prev: `Fed ${fmt(fedNow, 2, { unit: " %" })}${fedChange ? ` desde el ${day(fedChange.d)} · antes ${fmt(fedChange.before, 2, { unit: " %" })}` : ""}`, tone: gap > 0.25 ? "bear" : gap < -0.25 ? "bull" : "flat", act: "Diario", today: `${fmt(gap, 2, { sign: true })} frente al tipo de la Fed: ${gap > 0.25 ? `el mercado espera unas ${Math.max(1, Math.round(gap / 0.25))} subidas de 25 puntos básicos` : gap < -0.25 ? `el mercado espera unas ${Math.max(1, Math.round(-gap / 0.25))} bajadas` : "sin cambios esperados"}.`, info: INFO.y2, spark: [sp(y2Spark, "--bear"), sp(fedSpark, "--muted")] },
    ],
    p3: [
      { id: "clig7", title: "CLI del G7 · indicador principal AWNexus", now: fmt(last(g7)?.value, Math.abs((last(g7)?.value ?? 0) - (last(g7, 2)?.value ?? 0)) < 0.005 ? 3 : 2), prev: `${pm(g7)} · antes ${fmt(last(g7, 2)?.value, Math.abs((last(g7)?.value ?? 0) - (last(g7, 2)?.value ?? 0)) < 0.005 ? 3 : 2)} (${pm(g7, 2)})`, tone: g7s > 0 ? "bull" : g7s === 0 ? "warn" : "bear", act: `Mensual · ${nextRel("cli", last(g7)?.period)}`, today: g7s > 0 ? `Sigue subiendo${g7d < (delta(g7, 2) ?? 0) / 2 ? ", cada vez más despacio" : ""}. Es el pilar que sostiene la economía.` : g7s === 0 ? `Plano (${fmt(g7d, 3, { sign: true })}): primer mes sin crecer = alerta. Un segundo mes cayendo sería la confirmación.` : "Gira a la baja: la señal de más peso del radar.", info: INFO.clig7, spark: [sp(tail(g7, 13), g7d >= 0 ? "--bull" : "--bear")], ref: 100 },
      { id: "clig20", title: "CLI del G20", now: fmt(last(g20)?.value, 2), prev: `${pm(g20)} · antes ${fmt(last(g20, 2)?.value, 2)} (${pm(g20, 2)})`, tone: g20d < 0 ? "warn" : "bull", act: `Mensual · ${nextRel("cli", last(g20)?.period)}`, today: g20d < 0 ? `${g20down >= 2 ? `${g20down} meses cayendo` : "Cae"}${(last(g20)?.value ?? 100) < 100 ? " y ya está bajo 100" : ""}. Incluye a China y a los emergentes.` : "Sube: el ciclo global acompaña.", info: INFO.clig20, spark: [sp(tail(g20, 13), g20d < 0 ? "--warn" : "--bull")], ref: 100 },
      { id: "uscli", title: "CLI de EE. UU. (USCLI)", now: fmt(last(us)?.value, 2), prev: `${pm(us)} · antes ${fmt(last(us, 2)?.value, 2)} (${pm(us, 2)})`, tone: uss > 0 ? "bull" : uss === 0 ? "warn" : "bear", act: `Mensual · OCDE, el mismo día que el G7 · ${nextRel("cli", last(us)?.period)}`, today: uss > 0 ? "Sube: la economía de EE. UU. todavía acelera frente a su tendencia." : uss === 0 ? "Plano: primer mes sin crecer, alerta." : "Gira a la baja: en el método fue la primera señal de la tesis bajista de 2021.", info: INFO.uscli, spark: [sp(tail(us, 13), usd >= 0 ? "--bull" : "--bear")], ref: 100 },
      { id: "claims", title: "Subsidios por desempleo (media 4 semanas)", now: fmt(clNow, 0), prev: `${pdy(claims)} · antes ${fmt(last(claims, 2)?.value, 0)} (${pdy(claims, 2)})`, tone: clUp >= 3 ? "bear" : clNow <= clMin * 1.05 ? "bull" : "flat", act: `Semanal, cada jueves · ${nx("subsidios", "")}`, today: clUp >= 3 ? `Suben ${clUp} semanas seguidas: primer aviso de daño en el empleo.` : clNow <= clMin * 1.05 ? "Cerca del mínimo del año: las empresas casi no despiden." : "Estables.", info: INFO.claims, spark: [sp(tail(claims, 26), "--bull")] },
      { id: "retail", title: "Ventas minoristas reales · pilar", now: fmt(retailY, 1, { sign: true, unit: " %" }), prev: `3 meses ${fmt(retail3, 1, { sign: true, unit: " %" })} · ${month(last(retailR)?.period)}`, tone: retailTone, act: `Mensual · ${nextRel("retail", last(retailR)?.period)}`, today: retailY < 0 ? "El consumo real cae frente a hace un año: el pilar del consumo se rompe." : retail3 > 0 ? "El consumo real crece en el año y en los últimos 3 meses: sostiene la expansión." : "Crece en el año pero se frena en los últimos 3 meses: vigilar.", info: INFO.retail, spark: [sp(tail(retailR, 24), TONE_COLOR[retailTone])] },
      { id: "permit", title: "Permisos de construcción", now: `${fmt((last(permit)?.value ?? NaN) / 1000, 3)} M`, prev: `${pm(permit)} · antes ${fmt((last(permit, 2)?.value ?? NaN) / 1000, 3)} M (${pm(permit, 2)})`, tone: permitYoY < -5 ? "bear" : permitYoY > 5 ? "bull" : "flat", act: `Mensual · ${nextRel("permit", last(permit)?.period)}`, today: `${fmt(permitM, 1, { sign: true, unit: " %" })} en el mes y ${fmt(permitYoY, 1, { sign: true, unit: " %" })} en el año.${permitYoY < -5 ? " Los tipos altos frenan la vivienda." : ""}`, info: INFO.permit, spark: [sp(tail(permit, 13).map(p => ({ ...p, value: p.value / 1000 })), permitYoY < -5 ? "--bear" : "--bull")] },
      { id: "mich", title: "Confianza del consumidor (Michigan)", now: fmt(michNow, 1), prev: `${pm(mich)} · antes ${fmt(last(mich, 2)?.value, 1)} (${pm(mich, 2)})`, tone: michNow < 55 ? "bear" : michNow > 70 ? "bull" : "flat", act: `Mensual · ${nextRel("mich", last(mich)?.period)}`, today: michNow < 55 ? "Muy baja: el consumidor está pesimista por los precios." : "Confianza en niveles normales.", info: INFO.mich, spark: [sp(tail(mich, 13), "--bear")] },
      { id: "capgoods", title: "Nuevos pedidos manufactureros (bienes de capital)", now: fmt(capNow, 1, { sign: true, unit: " %" }), prev: `${pm(capY)} · antes ${fmt(last(capY, 2)?.value, 1, { sign: true, unit: " %" })} (${pm(capY, 2)})`, tone: capNow > 0 ? "bull" : "bear", act: `Mensual · ${nextRel("capgoods", last(capY)?.period)}`, today: capNow > 0 ? "Las empresas siguen invirtiendo, sobre todo en IA." : "La inversión empresarial cae.", info: INFO.capgoods, spark: [sp(tail(capY, 13), "--bull")] },
      { id: "m1", title: "M1 real · crecimiento en 6 meses", now: fmt(m1s, 1, { sign: true, unit: " %" }), prev: `${pm(m1)} · antes ${fmt(m1sPrev, 1, { sign: true, unit: " %" })} (${pm(m1, 2)})`, tone: (m1s ?? 0) < 0 ? "bear" : "bull", act: `Mensual · ${nextRel("m1", last(m1)?.period)}`, today: (m1s ?? 0) < 0 ? "Por debajo de 0: contracción del dinero disponible, la alerta del método." : (m1s ?? 0) < (m1sPrev ?? 0) ? "Positivo, aunque frena: la liquidez real sigue creciendo (la alerta del método es bajo 0)." : "La liquidez real crece: viento de cola para el riesgo.", info: INFO.m1, spark: [sp(tail(m1, 13), (m1s ?? 0) < 0 ? "--bear" : "--bull")] },
      { id: "curve", title: "Curva 10 años − 2 años", now: fmt(curveNow, 2, { sign: true }), prev: `hace 3 meses ${fmt(curve3, 2, { sign: true })}`, tone: curveNow <= 0 || (curveNow <= 0.25 && curveNow < curve3) ? "bear" : curveNow < 0.5 ? "warn" : "bull", act: "Diario", today: curveNow <= 0 ? "Tocó 0: alerta estructural." : curveNow <= 0.25 && curveNow < curve3 ? "Por debajo de +0,25 y aplanándose: vota en contra. Tocar 0 es la alerta estructural." : curveNow < curve3 ? "Aplanándose hacia 0. Tocar 0 es la alerta estructural." : "Se empina: lectura sana.", info: INFO.curve, spark: [sp(weekly(curve).slice(-26), "--warn")], ref: 0 },
    ],
    p3c: [
      { id: "nfp", title: "Empleo no agrícola (NFP) · confirma la fase", now: fmt(nfpNow, 0, { sign: true }), prev: `media de 3 meses ${fmt(nfp3Now, 0, { sign: true })}`, tone: nfpTone, act: `Mensual · ${nextRel("nfp", last(nfpCh)?.period)}`, today: nfp3Now < 0 ? "Destrucción neta de empleo: confirma la desaceleración." : nfpNow < 0 ? `Se destruye empleo en el mes (${fmt(nfpNow, 0, { sign: true })}) y la media de 3 meses (${fmt(nfp3Now, 0, { sign: true })}) ${nfp3Now < 50_000 ? "queda por debajo de 50.000: empleo débil" : "aún aguanta"}. Primer aviso del empleo.` : nfp3Now < 50_000 ? `La media de 3 meses (${fmt(nfp3Now, 0, { sign: true })}) está por debajo de 50.000: empleo débil.` : nfpFade >= 3 ? `La media de 3 meses lleva ${nfpFade} meses bajando: el empleo pierde impulso. ${g7d < 0 ? "Con el CLI del G7 cayendo, aumenta la evidencia de desaceleración." : "El CLI del G7 todavía sube: falta su confirmación."}` : `El empleo sigue creciendo y sostiene la expansión${nfpFade ? ", aunque la media de 3 meses baja" : ""}.`, info: INFO.nfp, spark: [sp(tail(nfpCh, 24), TONE_COLOR[nfpTone]), sp(tail(nfp3, 24), "--muted")], ref: 0 },
    ],
    p4: [
      { id: "xlyxlp", title: "XLY/XLP · lujo frente a básico (diario)", now: fmt(rNow, 3), prev: `ayer ${fmt(xlyxlp[xlyxlp.length - 2]?.value, 3)} · EMA 50 ${fmt(r50, 3)} · EMA 200 ${fmt(r200, 3)}`, tone: rNow < r50 && rNow < r200 ? "bear" : rNow > r50 && rNow > r200 ? "bull" : "warn", act: "Diario", today: rNow < r50 && rNow < r200 ? `Por debajo de sus dos medias: lidera lo defensivo. En 12 meses, ${fmt(r12, 1, { sign: true, unit: " %" })}.` : rNow > r50 && rNow > r200 ? "Sobre sus dos medias: el dinero vuelve al riesgo." : "Entre sus dos medias: transición.", info: INFO.xlyxlp, spark: [sp(tail(xlyxlp, 30), "--bear"), sp(tail(e50, 30), "--muted"), sp(tail(e200, 30), "--warn")] },
      ...dailyCards(),
      { hidden: true, id: "roc5", title: "Regla del −10 (ROC 5 semanal)", now: `Lujo ${fmt(last(rocI)?.value, 1)}`, prev: `Financiero ${fmt(last(rocF)?.value, 1)} · ROC 5 semanas de XLY/XLP y XLF/XLP`, tone: total ? "bear" : partial ? "warn" : "flat", act: "Semanal, al cierre del viernes", today: total ? "Los dos en −10: confirmación total. Cerrar compras." : partial ? `${minI <= -10 ? `XLY tocó ${fmt(minI, 1)}${minIDate ? ` el ${day(minIDate)}` : ""}` : `XLF tocó ${fmt(minF, 1)}`} (alerta parcial). ${minI <= -10 ? `XLF no pasó de ${fmt(minF, 1)}` : `XLY no pasó de ${fmt(minI, 1)}`}: sin confirmación total.` : "Ninguno cerca de −10.", info: INFO.roc5, spark: [sp(tail(rocI, 26), "--warn"), sp(tail(rocF, 26), "--muted")], ref: -10 },
      { hidden: true, id: "roc12", title: "Ciclo del consumo (XLY/XLP, 12 meses)", now: fmt(roc12Now, 1, { sign: true, unit: " %" }), prev: `${pm(roc12)} · antes ${fmt(last(roc12, 2)?.value, 1, { sign: true, unit: " %" })} (${pm(roc12, 2)})`, tone: roc12Now < 0 ? "bear" : "bull", act: "Mensual, al cierre de mes", today: roc12Now < 0 ? "Negativo: el consumo de lujo lleva un año perdiendo frente al consumo básico." : "Positivo: el dinero vuelve al consumo de lujo.", info: INFO.roc12, spark: [sp(tail(roc12, 13), roc12Now < 0 ? "--bear" : "--bull")], ref: 0 },
      { hidden: true, id: "secbreadth", title: "Amplitud sectorial (sectores en tendencia)", now: `${secNow} de ${SECTORS.length}`, prev: `hace 3 meses ${secHist[8]} · hace 6 meses ${secHist[5]}`, tone: secImpulse ? "bull" : secNow <= 2 ? "bear" : secNow > 6 ? "bull" : "flat", act: "Mensual, al cierre de mes", today: secImpulse ? "Impulso de amplitud sectorial: de 2 o menos a más de 6 sectores en tendencia." : secNow <= 2 ? "Casi ningún sector en tendencia: zona de la que salen los impulsos." : `${secNow > 6 ? "Participación amplia" : "Participación parcial"}. El impulso llega al pasar de 2 o menos a más de 6.`, info: INFO.secbreadth, spark: [{ v: secHist, c: "--flat" }] },
    ],
    p6: [
      { id: "spx", title: "SPX frente a sus EMA 50 y 200", now: fmt(sNow, 0), prev: `EMA 50 ${fmt(s50, 0)} · EMA 200 ${fmt(s200, 0)}`, tone: priceTone, act: "Diario", today: `${spxM.text}, a ${fmt((sNow / spxMax - 1) * 100, 1, { unit: " %" })} del máximo del ${day(spxMaxDate)}.`, info: INFO.spx, spark: [sp(weekly(spxD).slice(-52), TONE_COLOR[priceTone]), sp(weekly(ema(spxD, 50)).slice(-52), "--muted"), sp(weekly(ema(spxD, 200)).slice(-52), "--warn")] },
      { id: "sox", title: "SOX · el líder (semiconductores)", now: fmt(soxNow, 0), prev: "nivel clave 10.500", tone: soxNow < 10500 ? "bear" : "bull", act: "Diario", today: `${fmt(fromMax(sox), 0, { unit: " %" })} desde su máximo y ${soxNow < 10500 ? "por debajo" : "por encima"} de 10.500, el nivel que separa manía de mercado bajista.`, info: INFO.sox, spark: [sp(weekly(sox).slice(-52), soxNow < 10500 ? "--bear" : "--bull")], ref: 10500 },
      { id: "s5fi", title: "% de acciones sobre su media de 50", now: `${fmt(breadth.pct50, 0)} %`, prev: `mínimo ${fmt(breadth.pct50Min, 0)} % el ${day(breadth.pct50MinDate)}`, tone: breadth.pct50 >= 90 ? "bull" : breadth.pct50 <= 20 ? "bear" : "flat", act: `Diario · cálculo propio al ${day(breadth.asOf)}`, today: impulseRecent ? `Impulso de 20 a 90 el ${day(impulse![1])} (desde ${day(impulse![0])}). Válido solo si la macro da permiso.` : breadth.pct50 >= 90 ? "En 90: si viene de cerca de 20 en pocas semanas, es un impulso." : `Sin impulso de 20 a 90 en el último año${impulse ? ` (el último, el ${day(impulse[1])})` : ""}.`, info: INFO.s5fi, spark: [{ v: breadth.pct50Daily?.v ?? breadth.pct50Weekly, c: "--flat" }], ref: 90 },
      { id: "vix", title: "VIX · el miedo", now: fmt(vixNow, 1), prev: `máximo de 1 mes ${fmt(vixMax, 1)}`, tone: sentTone, act: "Diario", today: vixNow > 30 ? "Miedo alto. Un pico no es un suelo por sí solo." : vixMax > 30 ? "El miedo baja sin haber llegado a capitulación." : "Sin miedo extremo.", info: INFO.vix, spark: [sp(weekly(vix).slice(-26), "--flat")] },
    ],
  };

  const gdp = F("A191RL1Q225SBEA"), unrate = toMonthly(F("UNRATE"));
  const coincident = [
    { label: `PIB ${(() => { const p = last(gdp)?.period ?? ""; const q = Math.floor(Number(p.slice(5, 7)) / 3) + 1; return `${q}.º trim.`; })()}`, value: fmt(last(gdp)?.value, 1, { sign: true, unit: " %" }), note: `antes ${fmt(last(gdp, 2)?.value, 1, { sign: true, unit: " %" })}` },
  ];
  const lagging = [
    { label: "Tasa de paro", value: fmt(last(unrate)?.value, 1, { unit: " %" }), note: `antes ${fmt(last(unrate, 2)?.value, 1, { unit: " %" })}` },
    { label: "Inflación subyacente (PCE)", value: fmt(last(pceCY)?.value, 2, { unit: " %" }), note: `antes ${fmt(last(pceCY, 2)?.value, 2, { unit: " %" })}` },
    { label: "Tipo de la Fed", value: `${fmt(fedNow - 0.25, 2)}–${fmt(fedNow, 2)} %`, note: fedChange ? `desde el ${day(fedChange.d)} · antes ${fmt(fedChange.before - 0.25, 2)}–${fmt(fedChange.before, 2)} %` : "rango objetivo" },
  ];

  const peak = spxMaxDate ?? asOf;
  const sectors = SECTORS.map(([sym, nm]) => {
    const s = close(sym), p = at(s, peak)?.value, now = last(s)?.value ?? NaN, wk = weekly(s);
    // Semana = desde el cierre del viernes pasado (la última semana del rastro puede estar en curso).
    const fri = wk.length >= 2 ? { d: wk[wk.length - 2].period, v: wk[wk.length - 2].value } : null;
    // Mes = cierre del último día del mes pasado.
    const thisMonth = (last(s)?.period ?? "").slice(0, 7), monP = [...s].reverse().find(x => x.period.slice(0, 7) < thisMonth), mon = monP ? { d: monP.period, v: monP.value } : null;
    const weeks = wk.slice(-6).flatMap((x, i, a) => i ? [{ d: x.period, ch: (x.value / a[i - 1].value - 1) * 100 }] : []);
    return { sym, name: nm, kind: CYCLICAL.includes(sym) ? "cyclical" as const : DEFENSIVE.includes(sym) ? "defensive" as const : null,
      d1: change(s, 1) ?? 0, w1: fri ? (now / fri.v - 1) * 100 : change(s, 5) ?? 0, m1: mon ? (now / mon.v - 1) * 100 : change(s, 21) ?? 0, m3: change(s, 63) ?? 0,
      peak: p ? ((last(s)?.value ?? p) / p - 1) * 100 : 0, price: now, fri, mon, weeks };
  }).sort((a, b) => b.w1 - a.w1);
  // ── Rotación diaria: el XLP sube y el XLY cae a la vez = el dinero pasa a defensivo ──
  const rotation: Rotation = (() => {
    const xlpS = close("XLP"), xlyM = new Map(close("XLY").map(p => [p.period, p.value]));
    const both = xlpS.filter(p => xlyM.has(p.period)).map(p => ({ d: p.period, xlp: p.value, xly: xlyM.get(p.period)!, ratio: xlyM.get(p.period)! / p.value }));
    const pc = (a: number, b: number) => (a / b - 1) * 100, n = both.length;
    const days: RotationDay[] = both.slice(-5).map((x, i) => { const prev = both[n - 5 + i - 1] ?? x; return { d: x.d, xlp: x.xlp, xlpCh: pc(x.xlp, prev.xlp), xly: x.xly, xlyCh: pc(x.xly, prev.xly), ratio: x.ratio, ratioCh: pc(x.ratio, prev.ratio) }; });
    const now = both[n - 1], ago = both[n - 6] ?? both[0];
    const xlp5 = now && ago ? pc(now.xlp, ago.xlp) : 0, xly5 = now && ago ? pc(now.xly, ago.xly) : 0, ratio5 = now && ago ? pc(now.ratio, ago.ratio) : 0;
    let streak = 0; for (let i = n - 1; i > 0 && Math.sign(both[i].ratio - both[i - 1].ratio) === Math.sign((now?.ratio ?? 0) - (both[n - 2]?.ratio ?? 0)); i--) streak++;
    const rE20 = last(ema(both.map(x => ({ period: x.d, value: x.ratio })), 20))?.value ?? NaN, ratioVsE20 = now ? pc(now.ratio, rE20) : 0;
    const alert = xlp5 >= 1 && xly5 <= -1 ? { tone: "bear" as CardTone, title: "Alerta: rotación defensiva", text: `En 5 sesiones el XLP sube ${fmt(xlp5, 1, { sign: true, unit: " %" })} y el XLY cae ${fmt(xly5, 1, { sign: true, unit: " %" })}: el dinero sale del lujo y se refugia en lo básico. Así avisó antes de las caídas de octubre y de diciembre.` }
      : ratio5 <= -2.5 ? { tone: "bear" as CardTone, title: "Alerta: el lujo pierde contra lo básico", text: `XLY/XLP ${fmt(ratio5, 1, { sign: true, unit: " %" })} en 5 sesiones: el apetito por el riesgo se enfría.` }
      : xly5 >= 1 && xlp5 <= -1 ? { tone: "bull" as CardTone, title: "Rotación al riesgo", text: `En 5 sesiones el XLY sube ${fmt(xly5, 1, { sign: true, unit: " %" })} y el XLP cae ${fmt(xlp5, 1, { sign: true, unit: " %" })}: el dinero vuelve al lujo.` }
      : ratio5 >= 2.5 ? { tone: "bull" as CardTone, title: "El lujo gana a lo básico", text: `XLY/XLP ${fmt(ratio5, 1, { sign: true, unit: " %" })} en 5 sesiones: vuelve el apetito por el riesgo. Si la macro no acompaña, suele ser rebote.` }
      : xlp5 <= -2 && xly5 <= -2 ? { tone: "warn" as CardTone, title: "Caen los dos: venta general", text: `XLP ${fmt(xlp5, 1, { sign: true, unit: " %" })} y XLY ${fmt(xly5, 1, { sign: true, unit: " %" })} en 5 sesiones: se vende de todo, no es rotación. Suele darse cerca de los mínimos.` }
      : { tone: "flat" as CardTone, title: "Sin rotación clara", text: `XLP ${fmt(xlp5, 1, { sign: true, unit: " %" })}, XLY ${fmt(xly5, 1, { sign: true, unit: " %" })} y XLY/XLP ${fmt(ratio5, 1, { sign: true, unit: " %" })} en 5 sesiones.` };
    // Las dos patas de la regla del −10, en diario y juntas.
    const xlfM = new Map(close("XLF").map(p => [p.period, p.value]));
    const both2 = both.filter(x => xlfM.has(x.d)).slice(-61);
    const b0 = both2[0], rebase = (v: number, v0: number) => v / v0 * 100;
    const pairD = both2.map(x => x.d), pairY = both2.map(x => rebase(x.ratio, b0?.ratio ?? 1)), pairF = both2.map(x => rebase(xlfM.get(x.d)! / x.xlp, b0 ? xlfM.get(b0.d)! / b0.xlp : 1));
    const ch = (a: number[], n: number) => a.length > n ? (a[a.length - 1] / a[a.length - 1 - n] - 1) * 100 : 0;
    const y5p = ch(pairY, 5), f5p = ch(pairF, 5), y60 = (pairY.at(-1) ?? 100) - 100, f60 = (pairF.at(-1) ?? 100) - 100;
    const roc5 = { xly: last(rocI)?.value ?? NaN, xlf: last(rocF)?.value ?? NaN };
    const pairTone: CardTone = y5p <= -1.5 && f5p <= -1.5 ? "bear" : y5p >= 1.5 && f5p >= 1.5 ? "bull" : (y5p <= -1.5 || f5p <= -1.5) ? "warn" : "flat";
    const reading = y5p <= -1.5 && f5p <= -1.5 ? "Caen los dos ratios: rotación defensiva amplia (consumo y bancos a la vez)."
      : y5p <= -1.5 ? "Cae el lujo y el financiero aguanta: la rotación es solo del consumo."
      : f5p <= -1.5 ? "Caen los bancos y el lujo aguanta: aviso desde el crédito."
      : y5p >= 1.5 && f5p >= 1.5 ? "Suben los dos: el dinero vuelve al ciclo."
      : "Sin rotación clara entre lujo, bancos y básico esta semana.";
    const pair = { d: pairD, xly: pairY, xlf: pairF, xly60: y60, xlf60: f60, xly5: y5p, xlf5: f5p, roc5, reading, tone: pairTone };
    return { days, xlp5, xly5, ratio5, streak, ratioVsE20, alert, pair };
  })();

  const toneOfCard = (id: string) => Object.values(cards).flat().find(c => c.id === id)?.tone;
  const answers: Reading["answers"] = {
    p1: { pill: name, tone: body === "green" ? "bull" : body === "red" ? "bear" : "warn", text: toward ? `desplazándose hacia ${toward}` : "estable en su cuadrante" },
    p2: { pill: gap > 0.25 ? "Subir tipos" : gap < -0.25 ? "Bajar tipos" : "Esperar", tone: gap > 0.25 ? "bear" : gap < -0.25 ? "bull" : "flat", text: `El PCE está ${pceAbove ? "por encima" : "por debajo"} de su media de 10 meses y el bono a 2 años cotiza ${fmt(Math.abs(gap) * 100, 0)} puntos básicos ${gap >= 0 ? "por encima" : "por debajo"} del tipo de la Fed.` },
    p3: (() => {
      const ids = ["claims", "retail", "capgoods", "m1", "permit"], tones = ids.map(id => toneOfCard(id));
      const ok = tones.filter(t => t === "bull").length, ko = tones.filter(t => t === "bear").length, empleo = nfpTone !== "bull";
      const pill = ok >= 3 && ko <= 1 ? (empleo ? "Sí, todavía" : "Sí") : ko >= 3 ? "No" : "Se frena";
      return { pill, tone: pill === "Sí" ? "bull" : pill === "No" ? "bear" : "warn", text: `${ok} de 5 señales de la economía real a favor${ko ? ` y ${ko} en contra` : ""}${empleo ? `; el empleo flojea (${fmt(nfpNow, 0, { sign: true })} en el último mes)` : ""}${g7s <= 0 ? " y el CLI del G7 dejó de crecer" : ""}.` };
    })(),
    p4: { pill: sectorsTone === "bear" ? (rotation.alert.tone === "bull" ? "Defensivo, pero rebota el lujo" : "A lo defensivo y al value") : sectorsTone === "bull" ? "A los cíclicos" : "Sin dirección clara", tone: sectorsTone, text: sectorsTone === "bear" ? (rotation.alert.tone === "bull" ? `A 3 y 12 meses lidera lo defensivo; esta semana el dinero vuelve al lujo (XLY ${fmt(rotation.xly5, 1, { sign: true, unit: " %" })} en 5 sesiones). ¿Rebote o giro? Lo confirma XLY/XLP sobre sus dos medias${rNow > r50 && rNow > r200 ? " (ya lo está)" : ` (le falta ${fmt(Math.max(r50, r200) / rNow * 100 - 100, 1)} %)`}.` : "Cuando el dinero se refugia, la tendencia suele ser bajista.") : sectorsTone === "bull" ? "Cuando lideran los cíclicos, el mercado apuesta por la economía." : "La rotación todavía no decide." },
    p5: (() => {
      const w = breadth.weighted, mv = w?.since.move ?? 0, heavy = w ? w.since.down.slice(0, 3).reduce((a, x) => a + x[1], 0) : 0;
      const concentrated = !!w && mv < 0 && heavy / mv >= 0.5 && breadth.ew > 0;
      const wide = !!w && w.belowW > 60;
      return { pill: concentrated ? "Los grandes arrastran el índice" : breadthTone === "bear" ? "El mercado se rompe por dentro" : wide ? `Debilidad amplia: el ${fmt(w!.belowW, 0)} % del peso bajo su media de 50` : breadthTone === "warn" ? "Participación débil" : breadthTone === "bull" ? "Participación sana" : "Participación normal", tone: wide ? "bear" : breadthTone === "bull" ? "bull" : breadthTone,
        text: w ? `Desde el techo del ${day(breadth.peak)}, el SPX ${fmt(mv, 0, { sign: true })} puntos: ${w.since.down.slice(0, 3).map(x => `${x[0]} ${fmt(x[1], 0, { sign: true })}`).join(", ")}${mv < 0 ? ` (${fmt(heavy / mv * 100, 0)} % de la caída)` : ""}. El SPX equiponderado, donde todas pesan igual, ${fmt(breadth.ew, 1, { sign: true, unit: " %" })}.` : `Desde el techo del ${day(breadth.peak)}, el SPX equiponderado ${fmt(breadth.ew, 1, { sign: true, unit: " %" })}.` };
    })(),
    p6: { pill: priceTone === "bear" ? ((sWeek ?? 0) > 1 ? "Rebote por debajo de las medias" : "Por debajo de las medias") : priceTone === "warn" ? "Entre medias" : "Sobre sus medias", tone: priceTone, text: `El SPX ${fmt(sWeek, 1, { sign: true, unit: " %" })} esta semana; ${spxM.text.toLowerCase()}.` },
  };
  const takes: Reading["takes"] = {
    p1: name === "Boom inflacionario" ? "En esta fase se puede seguir comprado, pero con cuidado y sin apalancamiento agresivo. Si el punto cruza a la izquierda, hacia Estanflación, toca reducir largos." : name === "Boom desinflacionario" ? "La fase de mayor exposición: es donde se busca la tendencia alcista de meses." : name === "Estanflación" ? "Tomar beneficios y reducir largos." : "Liquidez y esperar el suelo.",
    p2: `Mientras el IPC siga por encima de su EMA de 10 meses (hoy ${fmt(cpiEma, 2, { unit: " %" })}), la fórmula de compra no arranca. Y mientras el PCE siga sobre su media (${fmt(pceEma, 2, { unit: " %" })}), la Fed no ayuda.`,
    p3: "Los dos indicadores clave son el CLI del G7 (hacia el día 9-12) y la media de 4 semanas de los subsidios (cada jueves). Si giran los dos, la lectura pasa de «posible» a «probable».",
    p4: `Rotación de la semana — ${rotation.alert.title.replace(/^Alerta: /, "").toLowerCase()}. ${rotation.alert.tone === "bear" ? "El dinero se refugia: vigilar que el índice no supere sus medias." : rotation.alert.tone === "bull" ? "Vuelve el apetito por el riesgo; si la macro no acompaña, suele ser rebote." : rotation.alert.tone === "warn" ? "Se vende de todo: suele pasar cerca de los mínimos; no perseguir la caída." : "Sin señal de rotación esta semana."} La regla del −10 (confirmación del método) se sigue en el paso 7.`,
    p5: "Si la mayoría de las empresas aguanta mientras caen los grandes, es una rotación lenta, como en 2000-2002. Si empiezan a soltar la cuerda (más mínimos, el equiponderado a la baja y la línea de máximos − mínimos bajo su media), se parecería a 2008.",
    p6: `Primera señal técnica de cambio: que el SPX cierre por encima de su EMA 200 (${fmt(s200, 0)}) y después de su EMA 50 (${fmt(s50, 0)}).`,
    p7: "",
  };

  // ── Fórmulas del método ──────────────────────────────
  const pct = (v: number | null | undefined) => fmt(v, 2, { unit: " %" });
  const cum = breadth.cum, lastI = last(rocI)?.value, lastF = last(rocF)?.value;
  const formulas: Formulas = {
    buy: [
      { id: "b-infl", label: "La inflación cruza por debajo de su EMA de 10 meses", ok: !cpiAbove, detail: `IPC ${pct(cpiNow)} frente a su EMA 10 ${pct(cpiEma)} (${month(last(cpiY)?.period)})`, source: "M20 · M09" },
      { id: "b-cli", label: "El CLI del G7 gira al alza", ok: g7s > 0, detail: `G7 ${fmt(last(g7)?.value, 2)} (${fmt(g7d, 2, { sign: true })} en el mes) · EE. UU. ${fmt(last(us)?.value, 2)} (${fmt(usd, 2, { sign: true })})`, source: "M20 · M03" },
      { id: "b-cum", label: "1.er impulso de participación: la línea acumulada de máximos − mínimos cruza sobre su media", ok: cum?.above === true, detail: cum ? `${cum.above ? "Por encima" : "Por debajo"} de su media desde el ${day(cum.since)}` : "Sin dato", source: "M20 · M18" },
      { id: "b-impulse", label: "2.º impulso: el % de acciones sobre su media de 50 pasa de ~20 a 90", ok: impulseRecent, detail: impulseRecent ? `De ${day(impulse![0])} a ${day(impulse![1])}` : `Hoy ${fmt(breadth.pct50, 0)} %; mínimo de 3 meses ${fmt(breadth.pct50Min, 0)} % el ${day(breadth.pct50MinDate)}`, source: "M20 · M19 · M11" },
    ],
    buyFilter: { id: "b-filter", label: "Filtro: con la inflación subiendo y la Fed restrictiva, el impulso de amplitud se descarta (agosto de 2022)", ok: cpiAbove && cpiRising && (gap > 0 || (y2d3 ?? 0) > 0), detail: `IPC ${cpiRising ? "subiendo" : "bajando"} · 2 años ${fmt(gap * 100, 0, { sign: true })} pb frente a la Fed`, source: "M19" },
    buyBoost: [
      { id: "b-xly", label: "XLY gana a XLP (el dinero vuelve al consumo de lujo)", ok: roc12Now > 0, detail: `ROC 12 meses de XLY/XLP ${fmt(roc12Now, 1, { sign: true, unit: " %" })}`, source: "M20 · M16" },
      { id: "b-ema50", label: "El SPX recupera su EMA 50 diaria (confirmación tardía)", ok: sNow > s50, detail: `SPX ${fmt(sNow, 0)} · EMA 50 ${fmt(s50, 0)}`, source: "M20" },
    ],
    sell: [
      { id: "s-cli", label: "El CLI se debilita: deja de crecer o cae (G7 o EE. UU.)", ok: g7s <= 0 || uss < 0, detail: `G7 ${fmt(g7d, 3, { sign: true })} · EE. UU. ${fmt(usd, 3, { sign: true })} en el último mes`, source: "M20 · M03" },
      { id: "s-cum", label: "Los máximos − mínimos acumulados se deterioran", ok: cum?.above === false, detail: cum ? `Línea ${cum.above ? "por encima" : "por debajo"} de su media desde el ${day(cum.since)}` : "Sin dato", source: "M20 · M18" },
      { id: "s-xly", label: "XLY cede frente a XLP", ok: roc12Now < 0, detail: `ROC 12 meses de XLY/XLP ${fmt(roc12Now, 1, { sign: true, unit: " %" })}`, source: "M20 · M16" },
    ],
    confirm: { id: "s-10", label: "Confirmación total: XLY/XLP y XLF/XLP tocan −10 (ROC 5 semanal)", ok: total, detail: `XLY/XLP ${fmt(lastI, 1)} · XLF/XLP ${fmt(lastF, 1)}${partial && !total ? ` · alerta parcial: uno llegó a −10 en las últimas 8 semanas (XLY ${fmt(minI, 1)}, XLF ${fmt(minF, 1)})` : ""}. Casi −10 no cuenta.`, source: "M17 · M18" },
  };

  // ── M04: adelantados uno a uno (Gregory exige al menos 3 alineados) y el precio como confirmación ──
  const allCards = Object.values(cards).flat(), toneOf = (id: string) => allCards.find(c => c.id === id)?.tone;
  const vote = (id: string, label: string, side: "bear" | "bull" | null, detail: string, source: string) => ({ id, label, side, detail, source });
  const byTone = (id: string, label: string, detail: string, source: string) => { const t = toneOf(id); return vote(id, label, t === "bear" ? "bear" : t === "bull" ? "bull" : null, detail, source); };
  const votes = [
    vote("y2", "Bono a 2 años frente a la Fed", gap > 0.25 ? "bear" : gap < -0.25 ? "bull" : null, gap > 0.25 ? `descuenta unas ${Math.max(1, Math.round(gap / 0.25))} subidas de la Fed` : gap < -0.25 ? `descuenta unas ${Math.max(1, Math.round(-gap / 0.25))} bajadas` : "sin cambios esperados", "M07 · M13"),
    vote("curve", "Curva 10 años − 2 años", curveNow <= 0.25 && curveNow < curve3 ? "bear" : null, `${fmt(curveNow, 2, { sign: true })}, hace 3 meses ${fmt(curve3, 2, { sign: true })}`, "M05"),
    // M03: «primer mes sin crecimiento: primera alerta; si el mes siguiente cae, atento a cortos». Un solo mes plano no vota.
    vote("clig7", "CLI del G7", g7s > 0 ? "bull" : g7s < 0 && g7prev <= 0 ? "bear" : null, g7s > 0 ? "sube" : g7s < 0 && g7prev <= 0 ? "segundo mes sin crecer y cayendo: confirma" : g7s === 0 ? "plano, primer mes sin crecer: alerta, aún no vota" : "primer mes cayendo: alerta, aún no vota", "M03 · M20"),
    byTone("permit", "Permisos de construcción", "vivienda, el primer sector que nota los tipos", "M01 · M02"),
    byTone("claims", "Subsidios por desempleo", "media de 4 semanas", "M01 · M02 · M04"),
    byTone("retail", "Ventas minoristas reales", "pilar del método: consumo real en el año", "M02 · M04"),
    byTone("capgoods", "Nuevos pedidos manufactureros", "bienes de capital, interanual", "M01 · M02"),
    byTone("m1", "M1 real", "liquidez real en 6 meses", "M02"),
    byTone("roc12", "XLY/XLP a 12 meses", "consumo de lujo frente a básico", "M16 · M20"),
  ];
  const strip = (v: typeof votes[number]): LeadVote => ({ id: v.id, label: v.label, detail: v.detail, source: v.source });
  const bearV = votes.filter(v => v.side === "bear").map(strip), bullV = votes.filter(v => v.side === "bull").map(strip), neutralV = votes.filter(v => !v.side).map(strip);
  const spxT = toneOf("spx");
  const price: Lead["price"] = spxT === "bear" ? "bear" : spxT === "bull" ? "bull" : "flat";
  const priceNote = price === "bear" ? "el SPX está bajo sus dos medias" : price === "bull" ? "el SPX está sobre sus dos medias" : "el SPX está entre sus medias";
  // M04: al menos 3 alineados hacia un lado y más que hacia el otro (validado mar–dic 2026 frente a márgenes de 2 y 3).
  const filterOn = formulas.buyFilter.ok;
  // Con el filtro del M20 activo (inflación subiendo y Fed restrictiva) las señales alcistas no cuentan: basta con 3 en contra.
  const side: Lead["side"] = filterOn ? (bearV.length >= 3 ? "bear" : null)
    : bearV.length >= 3 && bearV.length > bullV.length ? "bear" : bullV.length >= 3 && bullV.length > bearV.length ? "bull" : null;
  const filter = { on: filterOn, text: filterOn ? `Filtro de inflación activo: IPC ${fmt(cpiNow, 2, { unit: " %" })} sobre su EMA 10 y subiendo, con la Fed restrictiva. Las señales a favor no cuentan.` : `Filtro de inflación inactivo: IPC ${fmt(cpiNow, 2, { unit: " %" })}${cpiAbove ? (cpiRising ? " sube" : " sobre su EMA 10 pero frenando") : " bajo su EMA 10"}. Cuentan las dos direcciones.` };
  // Divergencia macro-precio: el precio rebota y los adelantados siguen en contra (o al revés).
  // La zona de venta es el rebote que llega a la resistencia (EMA 50) sin que la macro acompañe, como el 3-dic;
  // cerca del mínimo y lejos de la media no se vende (se espera el rebote).
  // El precio se lee solo con el SPX.
  const ndxD = spxD, ndxNow = last(ndxD)?.value ?? NaN, ndxE50 = last(ema(ndxD, 50))?.value ?? NaN, ndxW = tail(ndxD, 11).map(p => p.value);
  const ndxLow = Math.min(...ndxW), ndxHigh = Math.max(...ndxW), toE50 = ndxNow / ndxE50 - 1;
  const against = side === "bear" && toE50 < 0 && toE50 >= -0.03 && ndxNow / ndxLow - 1 >= 0.04 ? `Rebote sin macro: el SPX sube ${fmt((ndxNow / ndxLow - 1) * 100, 1)} % desde su mínimo reciente y llega a su EMA 50 (${fmt(ndxE50, 0)}) sin que los adelantados lo acompañen. Zona de venta mientras no cierre por encima.`
    : side === "bull" && toE50 > 0 && toE50 <= 0.03 && 1 - ndxNow / ndxHigh >= 0.04 ? `Caída sin macro: el SPX cede ${fmt((1 - ndxNow / ndxHigh) * 100, 1)} % desde su máximo reciente hasta su EMA 50 (${fmt(ndxE50, 0)}) y los adelantados siguen a favor. Zona de compra mientras aguante.`
    : side === "bear" && toE50 < -0.03 ? `El SPX está ${fmt(toE50 * 100, 1)} % por debajo de su EMA 50 (${fmt(ndxE50, 0)}): lejos de la zona de venta. No vender aquí abajo; esperar el rebote hacia la media.`
    : null;
  const nextFomc = [...(raw.releases?.fomc ?? []), ...FOMC_FALLBACK].filter(d => d >= asOf).sort()[0];
  const fedNext = nextFomc ? { date: nextFomc, text: gap > 0.25 ? `el bono a 2 años descuenta subida (unas ${Math.max(1, Math.round(gap / 0.25))} de 25 pb en total)` : gap < -0.25 ? `el bono a 2 años descuenta bajada (unas ${Math.max(1, Math.round(-gap / 0.25))} de 25 pb)` : "el bono a 2 años no descuenta cambios" } : null;
  // Termómetros: el SOX frente a su último mínimo y su media de 50; el petróleo frente a su media de 50 y su cambio en un mes.
  const soxPrevLow = (() => { const w = sox.slice(-41, -1); if (!w.length) return null; const m = w.reduce((a, b) => b.value < a.value ? b : a); return m; })();
  const soxE50 = last(ema(sox, 50))?.value ?? NaN;
  const clamp01 = (v: number) => Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0.5;
  const soxGauge: Omit<Gauge, "pos" | "ends"> = soxPrevLow && soxNow < soxPrevLow.value
    ? { id: "sox", title: "SOX · el líder", now: fmt(soxNow, 0), state: "Rompe su mínimo", tone: "bear", text: `Cierra por debajo de su mínimo del ${day(soxPrevLow.period)} (${fmt(soxPrevLow.value, 0)}): el líder sigue cayendo y suele arrastrar al mercado.` }
    : soxNow > soxE50
    ? { id: "sox", title: "SOX · el líder", now: fmt(soxNow, 0), state: "Recupera su media", tone: "bull", text: `Por encima de su media de 50 (${fmt(soxE50, 0)}): el líder respira.` }
    : soxPrevLow && soxNow / soxPrevLow.value - 1 <= 0.06
    ? { id: "sox", title: "SOX · el líder", now: fmt(soxNow, 0), state: "Prueba su mínimo", tone: "warn", text: `A ${fmt((soxNow / soxPrevLow.value - 1) * 100, 1)} % de su mínimo del ${day(soxPrevLow.period)} (${fmt(soxPrevLow.value, 0)}). Si aguanta, suele venir un rebote; si lo rompe, otra bajada.` }
    : { id: "sox", title: "SOX · el líder", now: fmt(soxNow, 0), state: "Bajo su media", tone: "bear", text: `${fmt((soxNow / soxE50 - 1) * 100, 1)} % por debajo de su media de 50 (${fmt(soxE50, 0)}).` };
  const oil = close("CL=F"), oilNow = last(oil)?.value ?? NaN, oilE50 = last(ema(oil, 50))?.value ?? NaN, oil1m = change(oil, 21) ?? 0;
  const oilGauge: Omit<Gauge, "pos" | "ends"> = oilNow < oilE50 && oil1m < 0
    ? { id: "oil", title: "Petróleo WTI", now: `${fmt(oilNow, 1)} $`, state: "Baja: alivio", tone: "bull", text: `${fmt(oil1m, 1, { sign: true, unit: " %" })} en un mes y bajo su media de 50 (${fmt(oilE50, 1)} $): resta presión a la inflación y a la Fed.` }
    : oilNow > oilE50 && oil1m > 0
    ? { id: "oil", title: "Petróleo WTI", now: `${fmt(oilNow, 1)} $`, state: "Sube: presión", tone: "bear", text: `${fmt(oil1m, 1, { sign: true, unit: " %" })} en un mes y sobre su media de 50 (${fmt(oilE50, 1)} $): aviva la inflación y las subidas de la Fed.` }
    : { id: "oil", title: "Petróleo WTI", now: `${fmt(oilNow, 1)} $`, state: "Sin dirección", tone: "flat", text: `${fmt(oil1m, 1, { sign: true, unit: " %" })} en un mes; media de 50 en ${fmt(oilE50, 1)} $.` };
  // Cobre frente a oro: apetito industrial frente a refugio. Probado desde 2000: con −10 % en 6 meses, el SPX cayó más de un 10 % en los 6 meses siguientes el 27 % de las veces (normal: 15 %).
  const cgR = ratio(close("HG=F"), close("GC=F")), cg6 = change(cgR, 126);
  const cgGauge: Gauge | null = cgR.length > 130 && cg6 !== null ? { id: "cugold", title: "Cobre / oro", now: fmt(cg6, 1, { sign: true, unit: " %" }),
    state: cg6 < -10 ? "Alerta: se apaga la industria" : cg6 < 0 ? "Baja: más refugio" : "Sube: apetito industrial", tone: cg6 < -10 ? "bear" : cg6 < 0 ? "warn" : "bull",
    text: `El cobre frente al oro ${fmt(cg6, 1, { sign: true, unit: " %" })} en 6 meses. Bajo −10 % es la alerta: antes de 2008 y 2020 avisó con 14 y 15 meses.`,
    pos: clamp01((cg6 + 20) / 40), ends: ["refugio", "industria"] } : null;
  const sides = Object.fromEntries(votes.map(v => [v.id, { label: v.label, side: v.side as "bear" | "bull" | null }]));
  const lead: Lead = { bear: bearV, bull: bullV, neutral: neutralV, sides, price, priceNote, side, filter, against, fedNext, gauges: [
    { id: "rot", title: "Rotación XLY/XLP", now: fmt(rotation.ratio5, 1, { sign: true, unit: " %" }), state: rotation.alert.title.replace(/^Alerta: /, ""), tone: rotation.alert.tone, text: rotation.alert.text, pos: clamp01((rotation.ratio5 + 5) / 10), ends: ["refugio", "riesgo"] },
    { ...soxGauge, pos: clamp01(((soxNow / soxE50 - 1) * 100 + 20) / 40), ends: ["débil", "fuerte"] },
    { ...oilGauge, pos: clamp01((15 - oil1m) / 30), ends: ["presión", "alivio"] },
    ...(cgGauge ? [cgGauge] : []),
  ] };
  // ── M03: fase del ciclo (nivel del CLI del G7 frente a 100 y su dirección) ──
  const g7Now = last(g7)?.value ?? NaN, steps3 = [1, 2, 3].map(k => (g7[g7.length - k]?.value ?? NaN) - (g7[g7.length - k - 1]?.value ?? NaN));
  const slowing = g7s > 0 && steps3[0] < steps3[1] && steps3[1] < steps3[2];
  const above = g7Now >= 100;
  const phase: Phase = above
    ? (g7s > 0 ? { n: 2, name: "Expansión madura (boom)", level: g7Now, state: slowing ? "sobre 100 y subiendo, cada vez más despacio: el pico se acerca" : "sobre 100 y subiendo", favors: "acciones en general y materias primas industriales", peak: slowing }
      : { n: 3, name: "Contracción temprana (desaceleración)", level: g7Now, state: g7s === 0 ? "sobre 100 y deja de crecer: pico en formación" : "sobre 100 y girando a la baja", favors: "rotar a defensivos, bonos de calidad y oro; vender rebotes", peak: g7s === 0 })
    : (g7s > 0 ? { n: 1, name: "Expansión temprana (recuperación)", level: g7Now, state: "bajo 100 y subiendo: ya tocó suelo", favors: "acciones cíclicas, small caps y emergentes", peak: false }
      : { n: 4, name: "Contracción profunda (recesión)", level: g7Now, state: "bajo 100 y cayendo", favors: "efectivo, bonos del Tesoro y oro; liquidez para comprar en el siguiente suelo", peak: false });
  // Confluencia de la lectura completa: adelantados + precio + fase del ciclo + cuadrante.
  const stag = name === "Estanflación";
  // El veredicto: confirmado (familias o M20) > anticipado por adelantados > familias > esperar.
  const m20Bear = formulas.sell.every(x => x.ok) && formulas.confirm.ok;
  if (!verdict.label.includes("confirmada")) {
    if (m20Bear) verdict = { label: "Tendencia bajista confirmada", tone: "bear", sub: "3 señales y −10" };
    else if (side === "bear" && phase.n === 4) verdict = { label: "Sesgo bajista", tone: "bear", sub: "Contracción profunda: tarde para vender; liquidez para el suelo" };
    else if (side === "bear" && phase.n === 3 && price === "bear" && stag) verdict = { label: "Sesgo bajista · alta convicción", tone: "bear", sub: "Fase 3 + Estanflación + adelantados y precio: vender rebotes" };
    // El rebote hasta la EMA 50 sin macro es en sí la zona de venta, esté el SPX bajo una o bajo las dos medias.
    else if (side === "bear") verdict = { label: "Sesgo bajista", tone: "bear", sub: against?.startsWith("Rebote sin macro") ? "Rebote sin macro: zona de venta" : price === "bear" ? "Adelantados y precio: vender rebotes" : "Adelantados en contra; falta el precio" };
    else if (side === "bull" && phase.n === 1 && price === "bull") verdict = { label: "Sesgo alcista · alta convicción", tone: "bull", sub: "Recuperación (fase 1) + adelantados y precio: comprar cíclicos" };
    else if (side === "bull") verdict = { label: "Sesgo alcista", tone: "bull", sub: price === "bull" ? "Adelantados y precio: comprar retrocesos" : "Adelantados a favor; falta el precio" };
  }
  if (side === "bear" && (name === "Boom inflacionario" || name === "Boom desinflacionario")) takes.p1 = `El cuadrante todavía es ${name}, pero los adelantados ya están en contra (${bearV.length} de ${votes.length}) y el CLI del G7 ${phase.n === 3 ? "dejó de crecer (fase 3 del método)" : "pierde fuerza"}: no es momento de seguir comprado. Vender rebotes y rotar a defensivos; si el punto cruza hacia Estanflación, la convicción es alta.`;
  if (!side && !verdict.label.includes("confirmada")) {
    verdict = { label: "Sin tendencia clara", tone: "flat", sub: filterOn && bullV.length >= 3 ? `${bearV.length} en contra · ${bullV.length} a favor que no cuentan (filtro de inflación)` : `${bearV.length} en contra · ${bullV.length} a favor: falta mayoría` };
    if (phase.n === 3 && (name === "Boom inflacionario" || name === "Boom desinflacionario")) takes.p1 = `El cuadrante todavía es ${name}, pero el CLI del G7 dejó de crecer (fase 3: primera alerta del método) y las señales están empatadas. No es momento de abrir compras nuevas: esperar al próximo dato del CLI. Si cae, el sesgo pasa a bajista y toca vender rebotes.`;
  }

  // ── Lo que está a punto de cambiar: los gatillos de compra del método y su distancia (se recalcula cada día) ──
  const agendaWhen = (re: RegExp) => { const a = agenda.find(x => re.test(x.title)); return a ? a.when.replace(/ · fecha aproximada$/, "").replace(/^Hacia el /, "hacia el ") : null; };
  const prevOf = (p: Point[], k = 2) => p[p.length - k]?.value ?? NaN;
  const pctTo = (now: number, target: number) => (target / now - 1) * 100;
  const e50s = ema(spxD, 50), e200s = ema(spxD, 200);
  const aboveBoth = (v: number, a: number, b: number) => v > a && v > b;
  const priceTrig = (id: string, name: string, d: Point[], a: Point[], b: Point[]): Trigger => {
    const now = last(d)?.value ?? NaN, m50 = last(a)?.value ?? NaN, m200 = last(b)?.value ?? NaN, top = Math.max(m50, m200);
    const hit = aboveBoth(now, m50, m200), fresh = hit && !aboveBoth(prevOf(d), prevOf(a), prevOf(b));
    const gap = hit ? 0 : pctTo(now, top);
    return { id, label: `${name} sobre sus dos medias (EMA 50 y 200)`, role: "confirmación del precio (no basta sola)", now: fmt(now, 0), target: `EMA 50 ${fmt(m50, 0)} · EMA 200 ${fmt(m200, 0)}`, gap, unit: "%", hit, fresh, source: "M20 · M04",
      text: hit ? `${fresh ? "En el último cierre pasa" : "Sigue"} por encima de sus dos medias: el precio confirma.` : `Le falta ${fmt(gap, 1, { sign: true, unit: " %" })} para cerrar sobre las dos (${now > Math.min(m50, m200) ? "ya supera una" : "está bajo las dos"}).` };
  };
  const rHit = aboveBoth(rNow, r50, r200), rFresh = rHit && !aboveBoth(prevOf(xlyxlp), prevOf(e50), prevOf(e200)), rGap = rHit ? 0 : pctTo(rNow, Math.max(r50, r200));
  const cpiHit = !cpiAbove, cpiFresh = cpiHit && (last(cpiY, 2)?.value ?? NaN) > (last(cpiE, 2)?.value ?? NaN);
  const cpiWhen = agendaWhen(/^IPC/), cliWhen0 = agendaWhen(/CLI/);
  const watch: Trigger[] = [
    { id: "w-xlyxlp", label: "XLY/XLP recupera sus dos medias (lujo frente a básico)", role: "señal de compra del método", now: fmt(rNow, 3), target: `EMA 50 ${fmt(r50, 3)} · EMA 200 ${fmt(r200, 3)}`, gap: rGap, unit: "%", hit: rHit, fresh: rFresh, source: "M12 · M15 · M16",
      text: rHit ? `${rFresh ? "En el último cierre recupera" : "Sigue sobre"} sus dos medias: según la mentoría, cuando pasa esto el mercado suele subir con fuerza.` : `${rNow > r50 ? "Ya está sobre la EMA 50; " : rNow > r200 ? "Ya está sobre la EMA 200; " : ""}le falta ${fmt(rGap, 1, { sign: true, unit: " %" })} para recuperar ${rNow > r50 ? "la EMA 200" : rNow > r200 ? "la EMA 50" : "las dos"}.` },
    priceTrig("w-spx", "El SPX", spxD, e50s, e200s),
    { id: "w-cpi", label: "La inflación cruza por debajo de su EMA de 10 meses", role: "condición de compra del método", now: fmt(cpiNow, 2, { unit: " %" }), target: `EMA 10 ${fmt(cpiEma, 2, { unit: " %" })}`, gap: cpiHit ? 0 : cpiNow - cpiEma, unit: "pp", hit: cpiHit, fresh: cpiFresh, source: "M20 · M09",
      text: cpiHit ? `${cpiFresh ? "Este mes cruza" : "Está"} por debajo: condición de compra del método cumplida.` : `Le faltan ${fmt(cpiNow - cpiEma, 2)} puntos; ${cpiRising ? "aún sube" : "ya va bajando"}.${cpiWhen ? ` Próximo IPC: ${cpiWhen}.` : ""}` },
    { id: "w-cli", label: "El CLI del G7 vuelve a subir", role: "voto a favor (puede decidir el veredicto)", now: fmt(last(g7)?.value, 2), target: "subida en el mes", gap: null, unit: "", hit: g7s > 0, fresh: g7s > 0 && g7prev <= 0, source: "M03 · M20",
      text: g7s > 0 ? "Sube: el CLI vota a favor." : `${g7s === 0 ? "Plano" : "Cae"} en el último dato.${cliWhen0 ? ` Próximo: ${cliWhen0}.` : ""}` },
  ];
  // ── Panel de adelantados: lo primero que hay que mirar ──
  const sideOf = (id: string) => lead.sides[id]?.side ?? null;
  const tr = (d: number, eps: number): "up" | "down" | "flat" => d > eps ? "up" : d < -eps ? "down" : "flat";
  const claims4 = claims[claims.length - 5]?.value ?? NaN, permitPrev = (permit[permit.length - 2]?.value ?? NaN);
  const g7dl = delta(g7, 1) ?? 0;
  const per = (sr: Point[], k: number, f: (p: Point) => string, daily = false) => { const q = sr[sr.length - k]; return q ? `${f(q)} (${daily ? day(q.period) : month(q.period)})` : "—"; };
  const g7v = (q: Point) => fmt(q.value, 3), clv = (q: Point) => fmt(q.value, 0), pv = (q: Point) => `${fmt(q.value / 1000, 3)} M`, cv = (q: Point) => fmt(q.value, 2, { sign: true });
  const pctv = (q: Point) => fmt(q.value, 1, { sign: true, unit: " %" });
  const gapPrev = (y2[y2.length - 2]?.value ?? NaN) - fedNow;
  const g7Alert = sideOf("clig7") === null && g7dl <= 0.01;
  const leaders: Leader[] = [
    { id: "clig7", label: "CLI del G7 · el indicador principal", now: fmt(last(g7)?.value, 3), trend: tr(g7dl, 0.01), trendText: `${fmt(g7dl, 3, { sign: true })} en el mes`, good: g7dl > 0.01 ? true : g7dl < -0.01 ? false : null, vote: sideOf("clig7"), alert: g7Alert,
      state: g7dl > 0.01 ? "Sube: bueno, la economía global se acelera" : g7Alert ? (g7dl < -0.01 ? "Primer mes cayendo: alerta. Si vuelve a caer, vota en contra" : "Plano: alerta. Si cae en el próximo dato, vota en contra y el veredicto pasa a sesgo bajista") : "Cae por segundo mes: vota en contra",
      prev: `dato de ${pm(g7)} · anterior ${per(g7, 2, g7v)}`, last: month(last(g7)?.period), next: agendaWhen(/CLI/) ?? "mensual", anticipates: "El ciclo global en 6–9 meses", source: "M03 · M20" },
    { id: "claims", label: "Subsidios por desempleo (media 4 semanas)", now: fmt(clNow, 0), trend: tr(clNow - claims4, 1000), trendText: `${fmt(clNow - claims4, 0, { sign: true })} en 4 semanas`, good: clNow < claims4, vote: sideOf("claims"), alert: false,
      state: clNow < claims4 - 1000 ? `Bajan (${fmt(clNow - claims4, 0, { sign: true })} en 4 semanas): bueno, hay menos despidos` : clNow > claims4 + 1000 ? `Suben (${fmt(clNow - claims4, 0, { sign: true })} en 4 semanas): malo, más despidos` : "Estables",
      prev: `semana del ${pdy(claims)} · anterior ${per(claims, 2, clv, true)}`, last: day(last(claims)?.period), next: agendaWhen(/Subsidios/) ?? "cada jueves", anticipates: "El empleo: suben antes de que se destruya", source: "M01 · M02" },
    { id: "permit", label: "Permisos de construcción", now: `${fmt((last(permit)?.value ?? NaN) / 1000, 3)} M`, trend: tr(last(permit)!.value - permitPrev, 1), trendText: `${fmt(permitM, 1, { sign: true, unit: " %" })} en el mes`, good: (permitM ?? 0) > 0, vote: sideOf("permit"), alert: false,
      state: (permitM ?? 0) < 0 ? `Caen (${fmt(permitM, 1, { sign: true, unit: " %" })} en el mes, ${fmt(permitYoY, 1, { sign: true, unit: " %" })} en el año): malo para la construcción` : `Suben (${fmt(permitM, 1, { sign: true, unit: " %" })} en el mes): bueno`,
      prev: `dato de ${pm(permit)} · anterior ${per(permit, 2, pv)}`, last: month(last(permit)?.period), next: nextRel("permit", last(permit)?.period).replace("próximo dato: ", "") || "mensual", anticipates: "La construcción y el PIB de los próximos trimestres", source: "M01" },
    { id: "curve", label: "Curva 10 años − 2 años", now: fmt(curveNow, 2, { sign: true }), trend: tr(curveNow - curve3, 0.03), trendText: "", good: curveNow > curve3, vote: sideOf("curve"), alert: false,
      state: curveNow <= 0 ? "Invertida: malo, alerta de recesión" : curveNow < curve3 ? `Se aplana (hace 3 meses ${fmt(curve3, 2, { sign: true })}): malo, avisa de frenazo` : `Se empina (hace 3 meses ${fmt(curve3, 2, { sign: true })}): bueno`,
      prev: `${pdy(curve)} · anterior ${per(curve, 2, cv, true)}`, last: day(last(curve)?.period), next: "diario", anticipates: "Frenazo o recesión si llega a 0 o se invierte", source: "M05" },
    { id: "y2", label: "Bono a 2 años frente a la Fed", now: `${fmt(gap * 100, 0, { sign: true })} pb`, trend: tr(y2d3 ?? 0, 0.05), trendText: "", good: (y2d3 ?? 0) < 0, vote: sideOf("y2"), alert: false,
      state: gap > 0.25 ? `El 2 años (${fmt(y2Now, 2, { unit: " %" })}) va por encima de la Fed (${fmt(fedNow, 2, { unit: " %" })}): descuenta unas ${Math.max(1, Math.round(gap / 0.25))} subidas. Malo para la bolsa` : gap < -0.25 ? `Descuenta bajadas de la Fed: bueno` : "No espera cambios de la Fed",
      prev: `${pdy(y2)} · anterior ${fmt(gapPrev * 100, 0, { sign: true })} pb (${pdy(y2, 2)})${fedChange ? ` · Fed ${fmt(fedNow, 2, { unit: " %" })} desde el ${day(fedChange.d)}, antes ${fmt(fedChange.before, 2, { unit: " %" })}` : ""}`, last: day(last(y2)?.period), next: "diario", anticipates: "La próxima decisión de la Fed", source: "M07 · M13" },
    { id: "capgoods", label: "Pedidos de bienes de capital", now: fmt(capNow, 1, { sign: true, unit: " %" }), trend: tr(capNow - (last(capY, 2)?.value ?? capNow), 0.5), trendText: "", good: capNow < 0 ? false : capNow >= (last(capY, 2)?.value ?? capNow) ? true : null, vote: sideOf("capgoods"), alert: false,
      state: capNow < 0 ? "Caen en el año: malo para la inversión" : capNow < (last(capY, 2)?.value ?? capNow) ? "Crecen en el año, pero menos que el mes anterior: vigilar" : "Crecen y aceleran: bueno",
      prev: `dato de ${pm(capY)} · anterior ${per(capY, 2, pctv)}`, last: month(last(capY)?.period), next: nextRel("capgoods", last(capY)?.period).replace("próximo dato: ", "") || "mensual", anticipates: "La inversión de las empresas", source: "M01 · M02" },
    { id: "m1", label: "M1 real (6 meses)", now: fmt(m1s, 1, { sign: true, unit: " %" }), trend: tr((m1s ?? 0) - (m1sPrev ?? 0), 0.1), trendText: "", good: (m1s ?? 0) < 0 ? false : (m1s ?? 0) >= (m1sPrev ?? 0) ? true : null, vote: sideOf("m1"), alert: false,
      state: (m1s ?? 0) < 0 ? "Bajo 0: malo, contracción del dinero (alerta del método)" : (m1s ?? 0) < (m1sPrev ?? 0) ? "Crece, pero menos: bien mientras siga sobre 0" : "Crece y acelera: bueno",
      prev: `dato de ${pm(m1)} · anterior ${fmt(m1sPrev, 1, { sign: true, unit: " %" })} (${pm(m1, 2)})`, last: month(last(m1)?.period), next: nextRel("m1", last(m1)?.period).replace("próximo dato: ", "") || "mensual", anticipates: "La liquidez: bajo 0 es la alerta", source: "M02" },
    { id: "retail", label: "Ventas minoristas reales", now: fmt(retailY, 1, { sign: true, unit: " %" }), trend: tr(retail3, 0.1), trendText: "", good: retailY < 0 ? false : retail3 > 0 ? true : null, vote: sideOf("retail"), alert: false,
      state: retailY < 0 ? "Caen en el año: malo, el consumo se rompe" : retail3 > 0 ? `Crecen en el año y en 3 meses (${fmt(retail3, 1, { sign: true, unit: " %" })}): bueno` : `Crecen en el año, pero caen en 3 meses (${fmt(retail3, 1, { sign: true, unit: " %" })}): vigilar`,
      prev: `dato de ${pm(retailR)} · anterior ${fmt(change(retailR.slice(0, -1), 12), 1, { sign: true, unit: " %" })} (${pm(retailR, 2)})`, last: month(last(retailR)?.period), next: nextRel("retail", last(retailR)?.period).replace("próximo dato: ", "") || "mensual", anticipates: "El consumo (dos tercios del PIB)", source: "M02 · M04" },
    { id: "roc12", label: "XLY/XLP · lujo frente a básico", now: fmt(rNow, 3), trend: tr(rotation.ratio5, 0.5), trendText: "", good: rotation.ratio5 > 0, vote: sideOf("roc12"), alert: false,
      state: `${rotation.ratio5 > 0.5 ? `Esta semana el dinero vuelve al lujo (${fmt(rotation.ratio5, 1, { sign: true, unit: " %" })}): bueno` : rotation.ratio5 < -0.5 ? `Esta semana el dinero se refugia (${fmt(rotation.ratio5, 1, { sign: true, unit: " %" })}): malo` : "Esta semana sin rotación clara"}. En 12 meses ${fmt(roc12Now, 1, { sign: true, unit: " %" })}${roc12Now < 0 ? ": por eso vota en contra" : ""}`,
      prev: `${pdy(xlyxlp)} · anterior ${per(xlyxlp, 2, q => fmt(q.value, 3), true)}`, last: day(asOf), next: "diario", anticipates: "Hacia dónde va el dinero, antes que la economía", source: "M12 · M16" },
  ];
  // ── Laboratorio: adelantados nuevos en prueba (sin voto). Probados desde los años 80 con 4 recesiones (docs/laboratorio-adelantados.md).
  const lab: LabItem[] = [];
  const NORMAL = "normal: 15 %";
  const baa = F("BAA10Y"), baaNow = last(baa)?.value ?? NaN, baa6 = baa[baa.length - 127]?.value ?? NaN, baaD = baaNow - baa6;
  if (baa.length > 130) lab.push({ id: "baa", label: "Diferencial de crédito (BAA)", now: fmt(baaNow, 2, { unit: " pp" }), prev: `${pdy(baa)} · anterior ${per(baa, 2, q => fmt(q.value, 2, { unit: " pp" }), true)}`,
    alert: baaD > 0.35, good: baaD > 0.35 ? false : baaD < 0 ? true : null,
    state: baaD > 0.35 ? `En alerta: se ensancha ${fmt(baaD, 2, { sign: true })} en 6 meses, el crédito se tensa` : baaD > 0 ? `Sube un poco (${fmt(baaD, 2, { sign: true })} en 6 meses): vigilar` : `Estable o se estrecha (${fmt(baaD, 2, { sign: true })} en 6 meses): el crédito fluye`,
    rule: "Alerta si sube más de +0,35 en 6 meses", history: `Avisó antes de las 4 recesiones desde 1990 (5 a 15 meses) · en alerta, el SPX cayó >10 % en 6 meses el 24 % de las veces (${NORMAL}) · 7 falsas alarmas` });
  const tmp = toMonthly(F("TEMPHELPS")), tmpY = yoyMonthly(tmp), tmpNow = last(tmpY)?.value ?? NaN;
  if (tmpY.length) lab.push({ id: "temp", label: "Empleo temporal", now: fmt(tmpNow, 1, { sign: true, unit: " %" }), prev: `dato de ${pm(tmp)} · anterior ${per(tmpY, 2, q => fmt(q.value, 1, { sign: true, unit: " %" }))}`,
    alert: tmpNow < 0, good: tmpNow < 0 ? false : tmpNow >= (last(tmpY, 2)?.value ?? tmpNow) ? true : null,
    state: tmpNow < 0 ? "En alerta: cae en el año, las empresas recortan lo primero que se corta" : tmpNow < (last(tmpY, 2)?.value ?? tmpNow) ? "Crece en el año, pero menos: vigilar" : "Crece en el año",
    rule: "Alerta si cae en el año", history: `Avisó antes de 2001, 2008 y 2020 (3 a 13 meses) · en alerta, el SPX cayó >10 % en 6 meses el 25 % de las veces (${NORMAL}) · 7 falsas alarmas` });
  const c3m = F("T10Y3M"), c3Now = last(c3m)?.value ?? NaN;
  if (c3m.length) lab.push({ id: "t10y3m", label: "Curva 10 años − 3 meses", now: fmt(c3Now, 2, { sign: true }), prev: `${pdy(c3m)} · anterior ${per(c3m, 2, q => fmt(q.value, 2, { sign: true }), true)}`,
    alert: c3Now <= 0, good: c3Now <= 0 ? false : c3Now > (c3m[c3m.length - 64]?.value ?? c3Now) ? true : null,
    state: c3Now <= 0 ? "En alerta: invertida, aviso de recesión a 9–17 meses" : c3Now < (c3m[c3m.length - 64]?.value ?? c3Now) ? `Sin invertir, pero se aplana (hace 3 meses ${fmt(c3m[c3m.length - 64]?.value, 2, { sign: true })}): vigilar` : `Sin invertir y se empina (hace 3 meses ${fmt(c3m[c3m.length - 64]?.value, 2, { sign: true })})`,
    rule: "Alerta si llega a 0 o menos", history: "La mejor anticipando recesiones: avisó antes de las 4 desde 1990 (9 a 17 meses) con solo 2 falsas alarmas · no sirve para el momento de la caída del SPX (14 %, normal 15 %)" });
  const nfci = F("NFCI"), nfNow = last(nfci)?.value ?? NaN, nf6 = nfci[nfci.length - 27]?.value ?? NaN, nfD = nfNow - nf6;
  if (nfci.length > 27) lab.push({ id: "nfci", label: "Condiciones financieras (NFCI, Fed de Chicago)", now: fmt(nfNow, 2, { sign: true }), prev: `semana del ${pdy(nfci)} · anterior ${per(nfci, 2, q => fmt(q.value, 2, { sign: true }), true)}`,
    alert: nfD > 0.25, good: nfD > 0.25 ? false : nfD < 0 ? true : null,
    state: nfD > 0.25 ? `En alerta: se endurecen ${fmt(nfD, 2, { sign: true })} en 6 meses` : nfD > 0 ? `Se endurecen un poco (${fmt(nfD, 2, { sign: true })} en 6 meses): vigilar` : `Se relajan (${fmt(nfD, 2, { sign: true })} en 6 meses): el dinero fluye`,
    rule: "Alerta si sube más de +0,25 en 6 meses (más alto = más tensión)", history: `En alerta, el SPX cayó >10 % en 6 meses el 35 % de las veces (${NORMAL}) · avisó antes de 1990, 2001 y 2008 (6 a 19 meses), no en 2020 · 5 falsas alarmas` });
  const trk = toMonthly(F("HTRUCKSSAAR")), trkY = (() => { const a = trk.slice(-3), b = trk.slice(-15, -12); if (a.length < 3 || b.length < 3) return NaN; return (a.reduce((x, p) => x + p.value, 0) / b.reduce((x, p) => x + p.value, 0) - 1) * 100; })();
  if (Number.isFinite(trkY)) lab.push({ id: "trucks", label: "Ventas de camiones pesados", now: fmt(trkY, 1, { sign: true, unit: " %" }), prev: `media de 3 meses frente a hace un año · dato de ${pm(trk)}: ${fmt((last(trk)?.value ?? NaN) * 1000, 0)} mil al año (anualizado) · anterior ${fmt((last(trk, 2)?.value ?? NaN) * 1000, 0)} mil (${pm(trk, 2)})`,
    alert: trkY < -15, good: trkY < -15 ? false : trkY > 0 ? true : null,
    state: trkY < -15 ? "En alerta: las empresas dejan de invertir en transporte" : trkY < 0 ? "Bajan en el año: vigilar" : "Suben en el año",
    rule: "Alerta si caen más de un 15 % en el año (media de 3 meses)", history: `En alerta, el SPX cayó >10 % en 6 meses el 31 % de las veces (${NORMAL}) · avisó antes de 1990, 2001 y 2008 (6 a 8 meses), no en 2020 · 6 falsas alarmas` });

  // Gráfico y distancia a la alerta de cada indicador del laboratorio.
  {
    const lastN = (pts: Point[], n: number) => pts.slice(-n);
    const thin = (pts: Point[], step: number) => pts.filter((_, i) => (pts.length - 1 - i) % step === 0);
    const diffN = (pts: Point[], n: number): Point[] => pts.slice(n).map((p, i) => ({ period: p.period, value: p.value - pts[i].value }));
    const trkAvgY: Point[] = trk.slice(14).map((p, i) => { const j = i + 14, a = trk.slice(j - 2, j + 1), b = trk.slice(j - 14, j - 11); return { period: p.period, value: (a.reduce((x, q) => x + q.value, 0) / b.reduce((x, q) => x + q.value, 0) - 1) * 100 }; });
    // [id, serie de la medida (≈2 años), umbral, la alerta salta por encima (true) o por debajo, decimales, unidad, nombre de la medida]
    // [id, medida a resolución completa (≈2 años), cada cuántos puntos se dibuja, umbral, alerta por encima (true) o por debajo, decimales, unidad, nombre]
    const specs: [string, Point[], number, number, boolean, number, string, string][] = [
      ["baa", lastN(diffN(baa, 126), 504), 5, 0.35, true, 2, " pp", "cambio en 6 meses"],
      ["temp", lastN(tmpY, 24), 1, 0, false, 1, " puntos", "variación en el año, %"],
      ["t10y3m", lastN(c3m, 504), 5, 0, false, 2, " pp", "nivel"],
      ["nfci", lastN(diffN(nfci, 26), 104), 1, 0.25, true, 2, "", "cambio en 6 meses"],
      ["trucks", lastN(trkAvgY, 24), 1, -15, false, 1, " puntos", "media de 3 meses frente a hace un año, %"],
    ];
    for (const [id, full, step, thr, above, dec, unit, metric] of specs) {
      const item = lab.find(l => l.id === id);
      if (!item || full.length < 6) continue;
      const all = full.map(p => p.value), now = all[all.length - 1];
      const lo = Math.min(...all), hi = Math.max(...all), calm = above ? lo : hi;
      const span = above ? thr - calm : calm - thr;
      const fill = item.alert ? 1 : span > 0 ? Math.min(1, Math.max(0, (above ? now - calm : calm - now) / span)) : 0;
      const gap = above ? thr - now : now - thr;
      // Última racha en alerta, por meses (un mes cuenta si tuvo algún dato en alerta).
      const months = [...new Set(full.map(p => p.period.slice(0, 7)))];
      const hitM = new Set(full.filter(p => above ? p.value > thr : p.value <= thr).map(p => p.period.slice(0, 7)));
      const end = months.map(m => hitM.has(m)).lastIndexOf(true); let start = end;
      while (start > 0 && hitM.has(months[start - 1])) start--;
      const m = (i: number) => month(`${months[i]}-01`);
      const lastAlert = end < 0 ? "sin alertas en este periodo" : end === months.length - 1 && item.alert ? `en alerta desde ${m(start)}` : `última alerta: ${m(start)}${start !== end ? ` – ${m(end)}` : ""}`;
      item.chart = { v: thin(full, step).map(p => p.value), from: month(full[0].period), threshold: thr, metric: `${metric}: de ${fmt(lo, dec, { sign: true })} a ${fmt(hi, dec, { sign: true })} · ${lastAlert}` };
      item.dist = { fill, text: item.alert ? "En alerta" : `Le faltan ${fmt(gap, dec)}${unit} para la alerta (${above ? `por encima de ${fmt(thr, dec, { sign: true })}` : `${fmt(thr, thr ? dec : 0)} o menos`})` };
    }
  }

  // ── Antes del dato: estimaciones medidas con datos pasados (si no aciertan, no se muestran como estimación) ──
  const previews: Preview[] = [];
  {
    // IPC: el cambio de la inflación anual depende de si el mes nuevo sube más o menos que el que sale de la cuenta.
    const nsa = toMonthly(F("CPIAUCNS")), mom = new Map(nsa.slice(1).map((p, i) => [p.period.slice(0, 7), p.value / nsa[i].value - 1]));
    const oilD = close("CL=F"), oilM = new Map<string, number>();
    { const acc = new Map<string, number[]>(); for (const q of oilD) { const k = q.period.slice(0, 7); acc.set(k, [...(acc.get(k) ?? []), q.value]); } for (const [k, v] of acc) oilM.set(k, v.reduce((a, b) => a + b, 0) / v.length); }
    const ym = (y: number, m: number) => `${y + Math.floor((m - 1) / 12)}-${String(((m - 1) % 12 + 12) % 12 + 1).padStart(2, "0")}`;
    const shift = (k: string, n: number) => ym(Number(k.slice(0, 4)), Number(k.slice(5, 7)) + n);
    const oilChg = (k: string) => { const a = oilM.get(k), b = oilM.get(shift(k, -1)); return a && b ? a / b - 1 : null; };
    const hat = (k: string) => { const same = [...mom].filter(([m]) => m.slice(5) === k.slice(5) && m < k).map(([, v]) => v); if (!same.length) return null; const o = oilChg(k); return same.reduce((a, b) => a + b, 0) / same.length + 0.02 * (o ?? 0); };
    let hit = 0, n = 0;
    for (const [k, v] of mom) { const drop = mom.get(shift(k, -12)), h = hat(k); if (drop === undefined || h === null || oilChg(k) === null) continue; n++; if ((h < drop) === (v < drop)) hit++; }
    const lastK = last(nsa)?.period.slice(0, 7);
    if (lastK) {
      const nextK = shift(lastK, 1), drop = mom.get(shift(nextK, -12)), h = hat(nextK);
      if (drop !== undefined && h !== null) {
        const crossTh = (1 + cpiEma / 100) * (1 + drop) / (1 + cpiNow / 100) - 1;
        const mes = new Date(`${nextK}-15T00:00:00Z`).toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" });
        const falls = h < drop, crosses = !cpiAbove || h < crossTh, oc = oilChg(nextK);
        previews.push({ id: "pv-cpi", title: `IPC de ${mes}`, when: agendaWhen(/^IPC/) ?? `a mediados de ${new Date(`${shift(nextK, 1)}-15T00:00:00Z`).toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" })}`, lean: crosses ? "bull" : falls ? "warn" : "bear",
          headline: `${falls ? "Lo más probable: la inflación anual baja" : "Lo más probable: la inflación anual sube"}${cpiAbove ? (crosses ? " y cruza su EMA 10: sería la señal de compra del método" : ", pero no le alcanza para cruzar su EMA 10") : ""}.`,
          detail: [
            `Para que la anual baje, el IPC de ${mes} tiene que subir menos de ${fmt(drop * 100, 2, { sign: true, unit: " %" })} en el mes (lo que subió hace un año, que sale de la cuenta).`,
            ...(cpiAbove ? [`Para cruzar su EMA 10 (${fmt(cpiEma, 2, { unit: " %" })}): menos de ${fmt(crossTh * 100, 2, { sign: true, unit: " %" })} en el mes.`] : []),
            `Estimación: ${fmt(h * 100, 2, { sign: true, unit: " %" })} en el mes (lo habitual en ${mes} y el petróleo del mes, ${fmt((oc ?? 0) * 100, 1, { sign: true, unit: " %" })}).`,
          ],
          accuracy: n ? `Acertó si la anual sube o baja ${hit} de ${n} meses medidos` : "Sin historial suficiente" });
      }
    }
  }
  {
    // CLI del G7: muy suave; dos estimaciones con su acierto (repetir el mes anterior y su aceleración).
    const cls = (x: number) => x > 0.01 ? "sube" : x < -0.01 ? "cae" : "plano";
    const dd = g7.slice(1).map((p, i) => p.value - g7[i].value);
    let hP = 0, hA = 0, n = 0;
    for (let i = 2; i < dd.length; i++) { n++; if (cls(dd[i - 1]) === cls(dd[i])) hP++; if (cls(2 * dd[i - 1] - dd[i - 2]) === cls(dd[i])) hA++; }
    if (dd.length >= 3) {
      const a = cls(dd[dd.length - 1]), b = cls(2 * dd[dd.length - 1] - dd[dd.length - 2]);
      const both = a === b ? a : `${a} o ${b}`;
      previews.push({ id: "pv-cli", title: "CLI del G7 (el líder)", when: agendaWhen(/CLI/) ?? "hacia el día 10", lean: both.includes("cae") ? "bear" : both === "sube" ? "bull" : "warn",
        headline: `Lo más probable: ${both}.${both.includes("cae") && sideOf("clig7") === null && g7s <= 0 ? " Si cae, sería el segundo mes sin crecer: el CLI votaría en contra y el veredicto pasaría a sesgo bajista." : ""}`,
        detail: [`Repetir lo del último mes (${fmt(dd[dd.length - 1], 3, { sign: true })}) da «${a}».`, `Seguir su aceleración (viene frenando: ${dd.slice(-3).map(x => fmt(x, 3, { sign: true })).join(" → ")}) da «${b}».`],
        accuracy: `Medido en ${n} meses: repetir acierta ${hP}, la aceleración ${hA}` });
    }
  }
  {
    // Empleo: los subsidios no anticipan bien la cifra; se muestran como contexto, sin estimación.
    const nfpItem = agendaWhen(/Empleo/);
    const cl4 = claims.slice(-4).reduce((a, p) => a + p.value, 0) / Math.min(4, claims.length), cl16 = claims.slice(-16, -4).reduce((a, p) => a + p.value, 0) / Math.max(1, Math.min(12, claims.length - 4));
    previews.push({ id: "pv-nfp", title: "Empleo (nóminas)", when: nfpItem ?? "primer viernes del mes", lean: "flat",
      headline: `Contexto: los subsidios de las últimas 4 semanas (${fmt(cl4, 0)}) están ${cl4 < cl16 ? "por debajo" : "por encima"} de los 3 meses anteriores (${fmt(cl16, 0)}).`,
      detail: ["Los subsidios solos no anticipan bien la cifra de empleo: medido en 2023–2026, acertaron aproximadamente 1 de cada 2 meses. Por eso no damos estimación."],
      accuracy: "Sin estimación: no supera el azar" });
  }
  {
    // Crédito bancario (SLOOS, trimestral): contexto; con más del 20 % de bancos endureciendo, más riesgo de caída del SPX.
    const sl = F("DRTSCILM"), slNow = last(sl)?.value;
    if (slNow !== undefined) previews.push({ id: "pv-sloos", title: "Crédito bancario (encuesta de la Fed)", when: "cada trimestre", lean: slNow > 20 ? "bear" : slNow > 0 ? "warn" : "bull",
      headline: `${fmt(slNow, 1)} % neto de bancos endurecen el crédito a empresas (${month(last(sl)?.period)}; antes ${fmt(last(sl, 2)?.value, 1)} %, ${month(last(sl, 2)?.period)}). ${slNow > 20 ? "Por encima de 20: los bancos cierran el grifo." : slNow > 0 ? "Endurecen un poco: sin alarma." : "Lo suavizan: el crédito fluye."}`,
      detail: ["Probado desde 1990: con más del 20 % endureciendo, el SPX cayó más de un 10 % en los 6 meses siguientes el 35 % de las veces (normal: 15 %). Pero no avisó antes de 2008 ni de 2020."],
      accuracy: "Contexto: sale cada 3 meses" });
  }
  {
    // PIB del trimestre: consumo e inversión de los meses ya publicados frente al trimestre anterior.
    const qOf = (p: string) => `${p.slice(0, 4)}-T${Math.floor((Number(p.slice(5, 7)) - 1) / 3) + 1}`;
    const avgQ = (pts: Point[], q: string) => { const v = pts.filter(p => qOf(p.period) === q).map(p => p.value); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN; };
    const lastQ = qOf(last(retailR)?.period ?? asOf), prevQ = (() => { const y = Number(lastQ.slice(0, 4)), t = Number(lastQ.slice(-1)); return t === 1 ? `${y - 1}-T4` : `${y}-T${t - 1}`; })();
    const cons = (avgQ(retailR, lastQ) / avgQ(retailR, prevQ) - 1) * 100, capQ = (avgQ(toMonthly(F("NEWORDER")), lastQ) / avgQ(toMonthly(F("NEWORDER")), prevQ) - 1) * 100;
    if (Number.isFinite(cons)) previews.push({ id: "pv-gdp", title: `PIB del ${lastQ.slice(-1)}.º trimestre`, when: agendaWhen(/PIB/) ?? "a finales del mes siguiente al trimestre", lean: cons > 0.3 && capQ > 0 ? "bull" : cons < 0 ? "bear" : "warn",
      headline: `Pista: consumo real ${fmt(cons, 1, { sign: true, unit: " %" })} e inversión (pedidos) ${fmt(capQ, 1, { sign: true, unit: " %" })} frente al trimestre anterior, con los meses ya publicados.`,
      detail: [`El trimestre anterior el PIB creció ${fmt(last(F("A191RL1Q225SBEA"))?.value, 1, { sign: true, unit: " %" })} anualizado.`, cons > 0.3 && capQ > 0 ? "Consumo e inversión siguen creciendo: apunta a otro PIB sólido." : cons < 0 ? "El consumo real cae: apunta a un PIB más débil." : "Consumo casi plano: apunta a un PIB más moderado."],
      accuracy: "Pista, sin acierto medido: hay pocos trimestres para probarla" });
  }

  // Capitulación (como el 15-dic): SPX ≥3 % bajo su EMA 50 y 2 o más señales de venta forzada.
  const stretch = sNow / s50 - 1;
  const capSignals = [
    rotation.alert.title.startsWith("Caen los dos") ? "venta general (XLY y XLP caen juntos)" : "",
    soxGauge.state === "Prueba su mínimo" ? "el SOX prueba su mínimo" : "",
    vixNow >= 25 ? `VIX en ${fmt(vixNow, 1)}` : "",
    breadth.pct50 <= 30 ? `solo un ${fmt(breadth.pct50, 0)} % de acciones sobre su media de 50` : "",
  ].filter(Boolean);
  const capActive = stretch <= -0.03 && capSignals.length >= 2;
  const capitulation = { active: capActive, stretch: stretch * 100, signals: capSignals,
    text: capActive ? `Capitulación: índice ${fmt(stretch * 100, 1)} % bajo su EMA 50 con ${capSignals.join(", ")}. Posible rebote hacia la media si gira; en 2026 salió bien 1 de 2 veces.`
      : stretch <= -0.03 ? `Índice ${fmt(stretch * 100, 1)} % bajo su EMA 50, sin señales de capitulación suficientes (${capSignals.length} de 2).` : "Sin capitulación." };
  // Orden: los recién cumplidos, luego los cumplidos y después los que están más cerca.
  watch.sort((a, b) => Number(b.fresh) - Number(a.fresh) || Number(b.hit) - Number(a.hit) || (a.gap === null ? 1 : 0) - (b.gap === null ? 1 : 0) || Math.abs(a.gap ?? 0) / (a.unit === "pp" ? 0.5 : 1) - Math.abs(b.gap ?? 0) / (b.unit === "pp" ? 0.5 : 1));

  // ── Hoy en tres frases: veredicto · economía y Fed · mercado ahora. Se escriben solas con los datos del día. ──
  takes.p7 = lead.side === "bear" ? "Sesgo bajista: nada de compras nuevas; vender los rebotes hacia la EMA 50 con tamaño pequeño y la salida (stop) por encima de la media. La decisión de entrar es tuya."
    : lead.side === "bull" ? "Sesgo alcista: comprar los retrocesos hacia la media, con tamaño definido y la salida por debajo. La decisión de entrar es tuya."
    : "Sin sesgo: no abrir posiciones nuevas grandes. Esperar a que 3 señales o más se pongan de un lado (el próximo CLI del G7 puede decidirlo). La decisión de entrar es tuya.";
  const threeSentences = (): string[] => {
    const nb = lead.bear.length, nu = lead.bull.length;
    const cliItem = agenda.find(a => /CLI/.test(a.title)), cliWhen = cliItem ? cliItem.when.replace(/ · fecha aproximada$/, "").replace(/^Hacia el /, "hacia el ") : "el mes que viene";
    const cliAlert = lead.sides.clig7?.side === null;
    const f1 = verdict.label.includes("confirmada") ? `${verdict.label}: ${nb} señales en contra y ${nu} a favor, y las fórmulas del método lo confirman.`
      : lead.side === "bear" ? `Sesgo bajista: ${nb} señales en contra y ${nu} a favor${lead.filter.on ? " (con la inflación subiendo y la Fed restrictiva, las de a favor no cuentan)" : ""}. ${phase.n === 3 ? "Estamos en la fase 3 del ciclo, la de vender rebotes." : phase.n === 4 ? "Fase 4: ya es tarde para vender; liquidez para el suelo." : ""}`
      : lead.side === "bull" ? `Sesgo alcista: ${nu} señales a favor y ${nb} en contra. ${phase.n === 1 ? "Fase 1 del ciclo: la de comprar cíclicos." : ""}`
      : `Sin tendencia clara: ${nb} señales en contra y ${nu} a favor.${cliAlert ? ` El CLI del G7 dejó de crecer (alerta) y su próximo dato, ${cliWhen}, decidirá: si cae, sesgo bajista; si sube, alcista.` : " Mejor esperar a que una de las dos lleve ventaja."}`;
    const good: Record<string, string> = { claims: "subsidios bajos", retail: `ventas reales ${fmt(retailY, 1, { sign: true, unit: " %" })} en el año`, capgoods: "pedidos al alza", m1: "la liquidez (M1) crece", clig7: "el CLI del G7 sube", permit: "la vivienda se reactiva" };
    const bad: Record<string, string> = { claims: "suben los subsidios", retail: "el consumo real cae", capgoods: "caen los pedidos", m1: "la liquidez se contrae", clig7: "el CLI del G7 cae", permit: "la vivienda se frena" };
    const econ = ["claims", "retail", "capgoods", "m1", "clig7", "permit"].map(id => ({ id, side: lead.sides[id]?.side }));
    const ok = econ.filter(x => x.side === "bull").map(x => good[x.id]), ko = econ.filter(x => x.side === "bear").map(x => bad[x.id]);
    const list = (a: string[]) => a.length > 1 ? `${a.slice(0, -1).join(", ")} y ${a.at(-1)}` : a[0] ?? "";
    const fedTxt = gap > 0.25 ? `el bono a 2 años descuenta unas ${Math.max(1, Math.round(gap / 0.25))} subidas más de la Fed` : gap < -0.25 ? `el bono a 2 años descuenta bajadas de la Fed` : "el bono a 2 años no espera cambios de la Fed";
    const f2 = `${ok.length >= ko.length ? "La economía todavía aguanta" : "La economía se frena"}${ok.length ? `: ${list(ok)}` : ""}.${ko.length ? ` Pero ${list(ko)}` : ""}${ko.length ? ", y " : " Y "}${fedTxt}${lead.filter.on ? ", con la inflación todavía subiendo" : ""}.`;
    const R = rotation, rot = R.alert.tone === "warn" ? `Se vende de todo (XLY ${fmt(R.xly5, 1, { sign: true, unit: " %" })} y XLP ${fmt(R.xlp5, 1, { sign: true, unit: " %" })} en la semana)`
      : R.alert.tone === "bear" ? `El dinero se refugia en lo defensivo (XLP ${fmt(R.xlp5, 1, { sign: true, unit: " %" })}, XLY ${fmt(R.xly5, 1, { sign: true, unit: " %" })} en la semana)`
      : R.alert.tone === "bull" ? `Vuelve el apetito por el riesgo (XLY ${fmt(R.xly5, 1, { sign: true, unit: " %" })} en la semana)` : "Sin rotación clara entre lujo y básico";
    const pos = `el SPX está ${fmt(Math.abs(toE50) * 100, 1)} % ${toE50 < 0 ? "por debajo" : "por encima"} de su media de 50`;
    const act = lead.against?.startsWith("Rebote") ? "zona de venta" : lead.against?.startsWith("Caída") ? "zona de compra"
      : lead.side === "bear" && toE50 < -0.03 ? "no perseguir la caída; esperar el rebote hacia la media" : lead.side === "bear" ? "vender rebotes" : lead.side === "bull" ? "comprar retrocesos" : "sin sesgo, mejor esperar";
    const soxG = soxGauge.state, oilG = oilGauge.state;
    const soxTxt = soxG === "Prueba su mínimo" ? "el SOX prueba su mínimo: si aguanta, puede venir un rebote" : soxG === "Rompe su mínimo" ? "el SOX rompe su mínimo: el líder sigue cayendo" : soxG === "Recupera su media" ? "el SOX recupera su media: el líder respira" : "el SOX sigue bajo su media";
    const oilTxt = oilG.startsWith("Baja") ? `El petróleo alivia (${fmt(oil1m, 1, { sign: true, unit: " %" })} en un mes)` : oilG.startsWith("Sube") ? `El petróleo presiona (${fmt(oil1m, 1, { sign: true, unit: " %" })} en un mes)` : "El petróleo no marca dirección";
    const short: Record<string, string> = { "w-xlyxlp": "XLY/XLP", "w-spx": "el SPX", "w-cpi": "la inflación", "w-cli": "el CLI del G7" };
    const fresh = watch.filter(w => w.fresh), near = watch.filter(w => !w.hit && w.gap !== null && (w.unit === "%" ? Math.abs(w.gap) <= 3 : Math.abs(w.gap) <= 0.5));
    const gapTxt = (w: Trigger) => w.unit === "pp" ? `${short[w.id]} a ${fmt(Math.abs(w.gap ?? 0), 2)} puntos de cruzar su EMA 10` : w.id === "w-xlyxlp" ? `XLY/XLP a ${fmt(Math.abs(w.gap ?? 0), 1)} % de su EMA 200` : `${short[w.id]} a ${fmt(Math.abs(w.gap ?? 0), 1)} % de sus dos medias`;
    const done: Record<string, string> = { "w-xlyxlp": "XLY/XLP recupera sus dos medias (señal de compra del método)", "w-spx": "el SPX cierra sobre sus dos medias (confirmación del precio)", "w-cpi": "la inflación cruza bajo su EMA 10 (condición de compra del método)", "w-cli": "el CLI del G7 vuelve a subir" };
    const watchTxt = fresh.length ? `En el último cierre: ${list(fresh.map(w => done[w.id]))}`
      : near.length ? `Cerca del gatillo de compra: ${list(near.slice(0, 3).map(gapTxt))}` : "Ningún gatillo de compra cerca";
    const f3 = lead.side ? `${rot} y ${pos}: ${act}. ${oilTxt} y ${soxTxt}.` : `${rot} y ${pos}. ${watchTxt}. ${oilTxt} y ${soxTxt}.`;
    return [f1.trim(), f2, f3];
  };
  const tk = (label: string, sym: string, digits: number, unit = "") => { const s = close(sym); return { label, value: `${fmt(last(s)?.value, digits)}${unit}`, change: change(s, 1) }; };
  const ticker = [tk("SPX", "^GSPC", 0), tk("VIX", "^VIX", 1),
    { label: "10 años", value: fmt(last(F("DGS10"))?.value, 2, { unit: " %" }), change: null }, { label: "2 años", value: fmt(y2Now, 2, { unit: " %" }), change: null },
    tk("WTI", "CL=F", 1), tk("Oro", "GC=F", 0), tk("Dólar", "DX-Y.NYB", 1)];

  return {
    asOf, fetchedAt: raw.fetchedAt, live, fedRate: fedNow, ticker,
    regime: { name, toward, body, x: cur.x, y: cur.y, trail, next: { name: nextName, condition: NEXT[name][0], now: NEXT[name][1] }, shifts, pending, events },
    families, verdict: { ...verdict, red, mixed, green, neutral }, lead, phase, watch, leaders, previews, lab, capitulation, sentences: threeSentences(),
    fed: { label: answers.p2.pill, text: fedLine }, cards, formulas, coincident, lagging, sectors, rotation, breadth,
    agenda, answers, takes,
  };
}
