/**
 * Radar Cazador: convierte las series oficiales y de mercado en la lectura completa
 * (7 familias, régimen, veredicto, tarjetas). Puro y determinista: mismas series → misma lectura.
 */
import { INFO, type Info, type AgendaItem } from "./content";
import { buildAgenda, type Releases } from "./agenda";
import { at, change, delta, ema, fmt, last, monthEnd, ratio, roc, tail, toMonthly, weekly, yoyMonthly, type Point } from "./math";

export type Raw = {
  fetchedAt: string;
  fred: Record<string, Point[]>;
  yahoo: Record<string, Point[]>;
  cli: { G7: Point[]; G20: Point[]; USA: Point[] };
  /** Próximas fechas de publicación (calendario de FRED), por clave de RELEASES. */
  releases?: Releases;
};
export type Breadth = {
  asOf: string; peak: string;
  m7: number; rest: number; spx: number; ew: number; qqq: number; qqew: number; m7detail: [string, number][];
  dow: { peak: string; points: number; top: [string, number][]; median: number };
  pct50: number; pct50Min: number; pct50MinDate: string; pct50Weekly: number[];
  newhl: { d: string[]; h: number[]; l: number[] };
};
export type CardTone = "bear" | "bull" | "warn" | "flat";
export type FamilyTone = "red" | "mixed" | "green" | "neutral";
export type Spark = { v: number[]; c: string };
export type Card = { id: string; title: string; now: string; prev: string; tone: CardTone; act: string; today: string; info: Info; spark?: Spark[]; ref?: number };
export type Family = { id: string; name: string; tone: FamilyTone; note: string; section: string };
export type Reading = {
  asOf: string; fetchedAt: string; live: boolean;
  /** live: todo fresco · partial: datos oficiales frescos, algunos precios de respaldo · backup: copia guardada. */
  feed?: "live" | "partial" | "backup";
  /** Fuentes que respondieron en la última descarga. */
  via?: string[];
  regime: { name: string; toward: string | null; body: FamilyTone; x: number; y: number; trail: { d: string; x: number; y: number }[] };
  families: Family[];
  verdict: { label: string; tone: CardTone; sub: string | null; red: number; mixed: number; green: number; neutral: number };
  sentences: string[];
  fed: { label: string; text: string };
  cards: Record<"p2" | "p3" | "p4" | "p4b" | "p6", Card[]>;
  coincident: { label: string; value: string; note: string }[];
  sectors: { sym: string; name: string; m1: number; m3: number; peak: number }[];
  breadth: Breadth;
  agenda: AgendaItem[];
  answers: Record<string, { pill: string; tone: CardTone; text: string }>;
  takes: Record<string, string>;
  ticker: { label: string; value: string; change: number | null }[];
};

const TONE_COLOR: Record<CardTone, string> = { bear: "--bear", bull: "--bull", warn: "--warn", flat: "--flat" };
const famTone = (t: CardTone): FamilyTone => t === "bear" ? "red" : t === "bull" ? "green" : t === "warn" ? "mixed" : "neutral";

const SECTORS: [string, string][] = [["XLK", "Tecnología"], ["XLC", "Comunicaciones"], ["XLY", "Consumo discrecional"], ["XLF", "Financiero"], ["XLI", "Industrial"], ["XLB", "Materiales"], ["XLE", "Energía"], ["XLRE", "Inmobiliario"], ["XLP", "Consumo básico"], ["XLV", "Salud"], ["XLU", "Servicios públicos"]];
const CYCLICAL = ["XLK", "XLY", "XLF", "XLC", "XLI", "XLB"], DEFENSIVE = ["XLP", "XLU", "XLV"];

const month = (p?: string) => p ? new Date(p.slice(0, 7) + "-15T00:00:00Z").toLocaleDateString("es-ES", { month: "short", year: "numeric", timeZone: "UTC" }).replace(".", "") : "";
const day = (p?: string) => p ? new Date(p + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "") : "";
const values = (p: Point[]) => p.map(x => Math.round(x.value * 10000) / 10000);

export function computeReading(raw: Raw, breadth: Breadth, live: boolean): Reading {
  const F = (k: string) => raw.fred[k] ?? [], Y = (k: string) => raw.yahoo[k] ?? [];
  const spxD = Y("^GSPC"), asOf = last(spxD)?.period ?? raw.fetchedAt.slice(0, 10);
  const today = raw.fetchedAt.slice(0, 10);
  const nx = (word: string, fallback: string) => { const w = agenda.find(a => a.title.toLowerCase().includes(word))?.when.split(" · ")[0]; return w ? `próximo dato: ${w.toLowerCase()}` : fallback; };

  // ── Inflación ───────────────────────────────────────────────
  const pceY = yoyMonthly(F("PCEPI")), pceE = ema(pceY, 10), pceCY = yoyMonthly(F("PCEPILFE"));
  const cpiY = yoyMonthly(F("CPIAUCNS")), cpiE = ema(cpiY, 10), sticky = toMonthly(F("CORESTICKM159SFRBATL"));
  const pceNow = last(pceY)?.value ?? NaN, pcePrev = last(pceY, 2)?.value ?? NaN, pceEma = last(pceE)?.value ?? NaN;
  const cpiNow = last(cpiY)?.value ?? NaN, cpiEma = last(cpiE)?.value ?? NaN;
  const cpiMax12 = Math.max(...tail(cpiY, 12).map(p => p.value));
  const stNow = last(sticky)?.value ?? NaN, stPrev = last(sticky, 2)?.value ?? NaN;
  const pceAbove = pceNow > pceEma, pceRising = pceNow > pcePrev;
  const inflationTone: CardTone = pceAbove ? (pceRising ? "bear" : "warn") : "bull";
  let accel = 0; for (let i = 1; i <= 6; i++) { const a = last(pceY, i), b = last(pceY, i + 1); if (a && b && a.value > b.value) accel++; else break; }

  // ── Bonos y Fed ─────────────────────────────────────────────
  const y2 = F("DGS2"), fed = F("DFEDTARU"), curve = F("T10Y2Y"), hy = F("BAMLH0A0HYM2");
  const y2Now = last(y2)?.value ?? NaN, fedNow = last(fed)?.value ?? NaN, gap = y2Now - fedNow;
  const y2d3 = delta(y2, 63), curveNow = last(curve)?.value ?? NaN, curve3 = curve[curve.length - 64]?.value ?? NaN;
  const hyNow = last(hy)?.value ?? NaN, hy1 = hy[hy.length - 22]?.value ?? NaN, hyd3 = delta(hy, 63) ?? 0;
  const hyMax = Math.max(...tail(hy, 252).map(p => p.value));
  let bondPts = 0; if ((y2d3 ?? 0) > 0.25 || gap > 0.25) bondPts++; if (hyd3 > 0.5) bondPts++; if (curveNow <= 0.1) bondPts++;
  const bondsTone: CardTone = bondPts >= 2 ? "bear" : bondPts === 1 ? "warn" : (y2d3 ?? 0) < -0.25 && hyd3 < 0 ? "bull" : "flat";

  // ── Crecimiento ─────────────────────────────────────────────
  const g7 = raw.cli.G7, g20 = raw.cli.G20;
  const g7d = delta(g7, 1) ?? 0, g20d = delta(g20, 1) ?? 0;
  let g20down = 0; for (let i = 1; i <= 12; i++) { const a = last(g20, i), b = last(g20, i + 1); if (a && b && a.value < b.value) g20down++; else break; }
  const claims = F("IC4WSA"), clNow = last(claims)?.value ?? NaN, clMin = Math.min(...tail(claims, 52).map(p => p.value));
  let clUp = 0; for (let i = 1; i <= 8; i++) { const a = last(claims, i), b = last(claims, i + 1); if (a && b && a.value > b.value) clUp++; else break; }
  const permit = toMonthly(F("PERMIT")), permitYoY = last(yoyMonthly(permit))?.value ?? NaN, permitM = change(permit, 1);
  const mich = toMonthly(F("UMCSENT")), michNow = last(mich)?.value ?? NaN;
  const capY = yoyMonthly(F("NEWORDER")), capNow = last(capY)?.value ?? NaN;
  let negatives = 0; if (g20d < 0) negatives++; if (clUp >= 3 || clNow > clMin * 1.15) negatives++; if (permitYoY < -5) negatives++; if (michNow < 55) negatives++; if (hyd3 > 0.5) negatives++;
  const growthTone: CardTone = g7d < 0 && negatives >= 2 ? "bear" : g7d > 0 && negatives <= 1 ? "bull" : "warn";

  // ── Sectores ────────────────────────────────────────────────
  const close = (s: string) => Y(s);
  const xlyxlp = ratio(close("XLY"), close("XLP")), e50 = ema(xlyxlp, 50), e200 = ema(xlyxlp, 200);
  const rNow = last(xlyxlp)?.value ?? NaN, r50 = last(e50)?.value ?? NaN, r200 = last(e200)?.value ?? NaN;
  const r12 = change(xlyxlp, 252);
  const wk = (a: string) => weekly(ratio(close(a), close("XLP"))), rocI = roc(wk("XLI"), 5), rocF = roc(wk("XLF"), 5);
  const minI = Math.min(...tail(rocI, 8).map(p => p.value)), minF = Math.min(...tail(rocF, 8).map(p => p.value));
  const minIDate = tail(rocI, 8).find(p => p.value === minI)?.period;
  const total = (last(rocI)?.value ?? 0) <= -10 && (last(rocF)?.value ?? 0) <= -10, partial = minI <= -10 || minF <= -10;
  const roc12 = roc(monthEnd(ratio(close("XLI"), close("XLP"))), 12), roc12Now = last(roc12)?.value ?? NaN;
  const r3 = (s: string) => change(close(s), 63) ?? 0, defAvg = DEFENSIVE.reduce((a, s) => a + r3(s), 0) / DEFENSIVE.length;
  const herd = CYCLICAL.filter(s => r3(s) > defAvg).length;
  const fromMax = (p: Point[]) => { const m = Math.max(...tail(p, 252).map(x => x.value)); return ((last(p)?.value ?? NaN) / m - 1) * 100; };
  const dowFM = fromMax(close("^DJI")), ndxFM = fromMax(close("^NDX"));
  let secNeg = 0; if (rNow < r50 && rNow < r200) secNeg++; if (roc12Now < 0) secNeg++; if (herd <= 2) secNeg++; if (total) secNeg += 2;
  const sectorsTone: CardTone = secNeg >= 2 ? "bear" : rNow > r50 && rNow > r200 && roc12Now > 0 ? "bull" : "warn";

  // ── Precio ──────────────────────────────────────────────────
  const s50 = last(ema(spxD, 50))?.value ?? NaN, s200 = last(ema(spxD, 200))?.value ?? NaN, sNow = last(spxD)?.value ?? NaN;
  const spxMax = Math.max(...tail(spxD, 252).map(p => p.value)), spxMaxDate = tail(spxD, 252).find(p => p.value === spxMax)?.period;
  const sox = close("^SOX"), soxNow = last(sox)?.value ?? NaN;
  const sWeek = change(weekly(spxD), 1);
  const priceTone: CardTone = sNow < s200 ? "bear" : sNow < s50 ? "warn" : "bull";

  // ── Amplitud y sentimiento ──────────────────────────────────
  const lowsNow = last(breadth.newhl.l) ?? 0;
  const breadthTone: CardTone = breadth.pct50 < 30 || lowsNow > 100 ? "bear" : breadth.pct50 >= 55 && lowsNow < 30 && breadth.rest > 0 ? "bull" : breadth.pct50 >= 45 ? "flat" : "warn";
  const vix = close("^VIX"), vixNow = last(vix)?.value ?? NaN, vixMax = Math.max(...tail(vix, 22).map(p => p.value));
  const sentTone: CardTone = vixNow > 30 ? "warn" : "flat";

  // ── Familias y régimen ──────────────────────────────────────
  const families: Family[] = [
    { id: "inflation", name: "Inflación", tone: famTone(inflationTone), note: pceAbove ? (pceRising ? "PCE acelerando" : "PCE alto, frenando") : "PCE bajo su media", section: "p2" },
    { id: "growth", name: "Crecimiento", tone: famTone(growthTone), note: g7d >= 0 ? (g20d < 0 ? "G7 sube; G20 y adelantados giran" : "CLI G7 al alza") : "CLI G7 girando a la baja", section: "p3" },
    { id: "bonds", name: "Bonos y Fed", tone: famTone(bondsTone), note: gap > 0.25 ? "descuenta subidas" : gap < -0.25 ? "descuenta bajadas" : "sin presión clara", section: "p2" },
    { id: "sectors", name: "Sectores", tone: famTone(sectorsTone), note: sectorsTone === "bear" ? "lidera lo defensivo" : sectorsTone === "bull" ? "lideran los cíclicos" : "rotación mixta", section: "p4" },
    { id: "price", name: "Precio", tone: famTone(priceTone), note: sNow < s200 ? "bajo EMA 50 y 200" : sNow < s50 ? "bajo EMA 50" : "sobre sus medias", section: "p6" },
    { id: "breadth", name: "Amplitud", tone: famTone(breadthTone), note: breadth.rest > 0 && breadth.m7 < 0 ? "las 493 aguantan" : breadthTone === "bear" ? "se rompe por dentro" : "participación media", section: "p5" },
    { id: "sentiment", name: "Sentimiento", tone: famTone(sentTone), note: vixNow > 30 ? "miedo alto" : vixMax > 30 ? "miedo sin capitulación" : "sin miedo extremo", section: "p6" },
  ];
  const count = (t: FamilyTone) => families.filter(f => f.tone === t).length;
  const red = count("red"), mixed = count("mixed"), green = count("green"), neutral = count("neutral");
  const growthRed = families[1].tone === "red", growthGreen = families[1].tone === "green";
  const verdict = red >= 5 && growthRed ? { label: "Tendencia bajista confirmada", tone: "bear" as CardTone, sub: null }
    : red >= 4 ? { label: "Sesgo bajista", tone: "bear" as CardTone, sub: "Sin confirmar" }
    : green >= 5 && growthGreen ? { label: "Tendencia alcista confirmada", tone: "bull" as CardTone, sub: null }
    : green >= 4 ? { label: "Sesgo alcista", tone: "bull" as CardTone, sub: "Sin confirmar" }
    : { label: "Sin tendencia clara", tone: "flat" as CardTone, sub: null };

  const pceByMonth = new Map(pceY.map((p, i) => [p.period, p.value - pceE[i].value]));
  const trail = g7.slice(3).flatMap((p, i) => { const yv = pceByMonth.get(p.period); return yv === undefined ? [] : [{ d: p.period, x: p.value - g7[i].value, y: yv }]; }).slice(-12);
  const cur = last(trail) ?? { d: "", x: 0, y: 0 }, prevT = trail[trail.length - 4] ?? cur;
  const regimeName = (x: number, y: number) => x >= 0 ? (y >= 0 ? "Boom inflacionario" : "Boom desinflacionario") : (y >= 0 ? "Estanflación" : "Recesión deflacionaria");
  const name = regimeName(cur.x, cur.y);
  const dx = cur.x - prevT.x, dy = cur.y - prevT.y;
  const toward = Math.abs(dx) + Math.abs(dy) < 0.05 ? null : regimeName(cur.x + dx * 3, cur.y + dy * 3) === name ? null : regimeName(cur.x + dx * 3, cur.y + dy * 3);
  const body: FamilyTone = name === "Boom desinflacionario" ? "green" : name === "Recesión deflacionaria" ? "red" : name === "Estanflación" ? "red" : "mixed";

  // ── Frases ──────────────────────────────────────────────────
  const fedLine = gap > 0.25 ? "el mercado espera más subidas de tipos" : gap < -0.25 ? "el mercado espera bajadas de tipos" : "el mercado no espera grandes cambios de la Fed";
  const s1 = `${name === "Boom inflacionario" ? "La economía de EE. UU. sigue creciendo, pero la inflación está por encima de su tendencia" : name === "Boom desinflacionario" ? "La economía crece y la inflación baja: el mejor entorno para la bolsa" : name === "Estanflación" ? "La inflación sigue alta mientras el crecimiento se frena" : "La economía y la inflación se enfrían a la vez"}, y ${fedLine}.`;
  const s2 = sectorsTone === "bear" ? `El mercado lo descuenta: el dinero se refugia en lo defensivo${breadth.m7 < 0 && breadth.rest > 0 ? " y caen los gigantes, aunque el resto del mercado aguanta" : ""}${priceTone === "bear" ? "; el S&P sigue por debajo de sus medias" : ""}.`
    : sectorsTone === "bull" ? "El dinero apuesta por la economía: lideran los sectores cíclicos." : "Los sectores no muestran todavía una dirección clara.";
  const s3 = verdict.label === "Sesgo bajista" ? `Sesgo bajista, todavía sin confirmar: ${growthRed ? "falta la confirmación del precio" : "faltan que el CLI del G7 gire a la baja y que los subsidios por desempleo suban"}.`
    : verdict.label === "Sesgo alcista" ? "Sesgo alcista, todavía sin confirmar: falta que el crecimiento y la amplitud lo acompañen."
    : verdict.label.includes("confirmada") ? `${verdict.label}: las familias de más peso ya acompañan.` : "Sin tendencia clara: las familias se contradicen; mejor esperar.";

  const agenda = buildAgenda(raw.releases, { clNow, clUp, cpiNow, cpiEma, cpiMax12, pceNow, pceEma, gap, michNow, permitYoY }, today);

  // ── Tarjetas ────────────────────────────────────────────────
  const sp = (p: Point[], c: string): Spark => ({ v: values(p), c });
  const fedSpark = weekly(fed).slice(-26), y2Spark = weekly(y2).slice(-26);
  const cards: Reading["cards"] = {
    p2: [
      { id: "pce", title: "PCE · inflación favorita de la Fed", now: fmt(pceNow, 2, { unit: " %" }), prev: `antes ${fmt(pcePrev, 2, { unit: " %" })}`, tone: inflationTone, act: `Mensual · ${nx("pce", "dato de " + month(last(pceY)?.period))}`, today: `${pceRising ? `Acelera${accel >= 2 ? ` por ${accel === 2 ? "segundo" : accel === 3 ? "tercer" : "cuarto"} mes seguido` : ""}` : "Frena"} y está ${pceAbove ? "por encima" : "por debajo"} de su media de 10 meses (${fmt(pceEma, 2, { unit: " %" })}).`, info: INFO.pce, spark: [sp(tail(pceY, 13), TONE_COLOR[inflationTone])] },
      { id: "pcecore", title: "PCE subyacente", now: fmt(last(pceCY)?.value, 2, { unit: " %" }), prev: `antes ${fmt(last(pceCY, 2)?.value, 2, { unit: " %" })}`, tone: (last(pceCY)?.value ?? 0) > (last(pceCY, 2)?.value ?? 0) ? "bear" : "warn", act: "Mensual", today: (last(pceCY)?.value ?? 0) > (last(pceCY, 2)?.value ?? 0) ? "Sin energía ni alimentos también acelera: la subida no es solo por el petróleo." : "La inflación de fondo se modera.", info: INFO.pcecore, spark: [sp(tail(pceCY, 13), "--bear")] },
      { id: "sticky", title: "Sticky CPI · inflación pegajosa", now: fmt(stNow, 2, { unit: " %" }), prev: `antes ${fmt(stPrev, 2, { unit: " %" })}`, tone: stNow > stPrev ? "bear" : "warn", act: "Mensual · junto al IPC", today: stNow - stPrev > 0.15 ? "Salta en un solo mes: la inflación se está incrustando." : stNow > stPrev ? "Sube poco a poco." : "Se modera: buena señal para la Fed.", info: INFO.sticky, spark: [sp(tail(sticky, 13), "--bear")] },
      { id: "cpi", title: "IPC frente a su EMA 10", now: fmt(cpiNow, 2, { unit: " %" }), prev: `media ${fmt(cpiEma, 2, { unit: " %" })}`, tone: cpiNow > cpiEma ? "bear" : "bull", act: `Mensual · ${nx("ipc", "dato de " + month(last(cpiY)?.period))}`, today: `${cpiNow > cpiEma ? "Por encima" : "Por debajo"} de su media (línea discontinua). El máximo de los últimos 12 meses, ${fmt(cpiMax12, 2, { unit: " %" })}, es el nivel que no debe romper.`, info: INFO.cpi, spark: [sp(tail(cpiY, 13), "--bear"), sp(tail(cpiE, 13), "--muted")] },
      { id: "y2", title: "Bono a 2 años frente a la Fed", now: fmt(y2Now, 2, { unit: " %" }), prev: `Fed ${fmt(fedNow, 2, { unit: " %" })}`, tone: gap > 0.25 ? "bear" : gap < -0.25 ? "bull" : "flat", act: "Diario", today: `${fmt(gap, 2, { sign: true })} frente al tipo de la Fed: ${gap > 0.25 ? `el mercado espera unas ${Math.max(1, Math.round(gap / 0.25))} subidas de 25 puntos básicos` : gap < -0.25 ? `el mercado espera unas ${Math.max(1, Math.round(-gap / 0.25))} bajadas` : "sin cambios esperados"}.`, info: INFO.y2, spark: [sp(y2Spark, "--bear"), sp(fedSpark, "--muted")] },
    ],
    p3: [
      { id: "clig7", title: "CLI del G7 · indicador principal AWNexus", now: fmt(last(g7)?.value, 2), prev: `antes ${fmt(last(g7, 2)?.value, 2)}`, tone: g7d > 0 ? "bull" : g7d === 0 ? "warn" : "bear", act: `Mensual · ${nx("cli", "dato de " + month(last(g7)?.period))}`, today: g7d > 0 ? `Sigue subiendo${g7d < (delta(g7, 2) ?? 0) / 2 ? ", cada vez más despacio" : ""}. Es el pilar que sostiene la economía.` : g7d === 0 ? "Primer mes sin crecer: alerta." : "Gira a la baja: la señal de más peso del radar.", info: INFO.clig7, spark: [sp(tail(g7, 13), g7d >= 0 ? "--bull" : "--bear")], ref: 100 },
      { id: "clig20", title: "CLI del G20", now: fmt(last(g20)?.value, 2), prev: `antes ${fmt(last(g20, 2)?.value, 2)}`, tone: g20d < 0 ? "warn" : "bull", act: "Mensual", today: g20d < 0 ? `${g20down >= 2 ? `${g20down} meses cayendo` : "Cae"}${(last(g20)?.value ?? 100) < 100 ? " y ya está bajo 100" : ""}. Incluye a China y a los emergentes.` : "Sube: el ciclo global acompaña.", info: INFO.clig20, spark: [sp(tail(g20, 13), g20d < 0 ? "--warn" : "--bull")], ref: 100 },
      { id: "claims", title: "Subsidios por desempleo (media 4 semanas)", now: fmt(clNow, 0), prev: `antes ${fmt(last(claims, 2)?.value, 0)}`, tone: clUp >= 3 ? "bear" : clNow <= clMin * 1.05 ? "bull" : "flat", act: "Semanal, cada jueves", today: clUp >= 3 ? `Suben ${clUp} semanas seguidas: primer aviso de daño en el empleo.` : clNow <= clMin * 1.05 ? "Cerca del mínimo del año: las empresas casi no despiden." : "Estables.", info: INFO.claims, spark: [sp(tail(claims, 26), "--bull")] },
      { id: "permit", title: "Permisos de construcción", now: `${fmt((last(permit)?.value ?? NaN) / 1000, 3)} M`, prev: `antes ${fmt((last(permit, 2)?.value ?? NaN) / 1000, 3)} M`, tone: permitYoY < -5 ? "bear" : permitYoY > 5 ? "bull" : "flat", act: "Mensual", today: `${fmt(permitM, 1, { sign: true, unit: " %" })} en el mes y ${fmt(permitYoY, 1, { sign: true, unit: " %" })} en el año.${permitYoY < -5 ? " Los tipos altos frenan la vivienda." : ""}`, info: INFO.permit, spark: [sp(tail(permit, 13).map(p => ({ ...p, value: p.value / 1000 })), permitYoY < -5 ? "--bear" : "--bull")] },
      { id: "mich", title: "Confianza del consumidor (Michigan)", now: fmt(michNow, 1), prev: `antes ${fmt(last(mich, 2)?.value, 1)}`, tone: michNow < 55 ? "bear" : michNow > 70 ? "bull" : "flat", act: "Mensual", today: michNow < 55 ? "Muy baja: el consumidor está pesimista por los precios." : "Confianza en niveles normales.", info: INFO.mich, spark: [sp(tail(mich, 13), "--bear")] },
      { id: "capgoods", title: "Pedidos de bienes de capital", now: fmt(capNow, 1, { sign: true, unit: " %" }), prev: `antes ${fmt(last(capY, 2)?.value, 1, { sign: true, unit: " %" })}`, tone: capNow > 0 ? "bull" : "bear", act: "Mensual", today: capNow > 0 ? "Las empresas siguen invirtiendo, sobre todo en IA." : "La inversión empresarial cae.", info: INFO.capgoods, spark: [sp(tail(capY, 13), "--bull")] },
      { id: "hy", title: "Diferencial de los bonos basura", now: fmt(hyNow, 2, { unit: " %" }), prev: `hace 1 mes ${fmt(hy1, 2, { unit: " %" })}`, tone: hyd3 > 0.5 ? "bear" : hyd3 < -0.3 ? "bull" : "flat", act: "Diario", today: hyNow >= hyMax - 0.02 ? "Máximo del año: los prestamistas temen impagos." : hyd3 > 0.5 ? "Sube con fuerza: el crédito se encarece." : "Estable.", info: INFO.hy, spark: [sp(weekly(hy).slice(-26), "--bear")] },
      { id: "curve", title: "Curva 10 años − 2 años", now: fmt(curveNow, 2, { sign: true }), prev: `hace 3 meses ${fmt(curve3, 2, { sign: true })}`, tone: curveNow <= 0 ? "bear" : curveNow < 0.5 ? "warn" : "bull", act: "Diario", today: curveNow <= 0 ? "Tocó 0: alerta estructural." : curveNow < curve3 ? "Aplanándose hacia 0. Tocar 0 es la alerta estructural." : "Se empina: lectura sana.", info: INFO.curve, spark: [sp(weekly(curve).slice(-26), "--warn")], ref: 0 },
    ],
    p4: [
      { id: "xlyxlp", title: "XLY/XLP · cíclico frente a defensivo", now: fmt(rNow, 3), prev: `EMA 50 ${fmt(r50, 3)} · EMA 200 ${fmt(r200, 3)}`, tone: rNow < r50 && rNow < r200 ? "bear" : rNow > r50 && rNow > r200 ? "bull" : "warn", act: "Diario", today: rNow < r50 && rNow < r200 ? `Por debajo de sus dos medias: lidera lo defensivo. En 12 meses, ${fmt(r12, 1, { sign: true, unit: " %" })}.` : rNow > r50 && rNow > r200 ? "Sobre sus dos medias: el dinero vuelve al riesgo." : "Entre sus dos medias: transición.", info: INFO.xlyxlp, spark: [sp(weekly(xlyxlp).slice(-52), "--bear"), sp(weekly(e50).slice(-52), "--muted"), sp(weekly(e200).slice(-52), "--warn")] },
      { id: "roc5", title: "Regla del −10 (ROC 5 semanal)", now: `XLI ${fmt(last(rocI)?.value, 1)}`, prev: `XLF ${fmt(last(rocF)?.value, 1)}`, tone: total ? "bear" : partial ? "warn" : "flat", act: "Semanal, al cierre del viernes", today: total ? "Los dos en −10: confirmación total. Cerrar compras." : partial ? `${minI <= -10 ? `XLI tocó ${fmt(minI, 1)}${minIDate ? ` el ${day(minIDate)}` : ""}` : `XLF tocó ${fmt(minF, 1)}`} (alerta parcial). ${minI <= -10 ? `XLF no pasó de ${fmt(minF, 1)}` : `XLI no pasó de ${fmt(minI, 1)}`}: sin confirmación total.` : "Ninguno cerca de −10.", info: INFO.roc5, spark: [sp(tail(rocI, 26), "--warn"), sp(tail(rocF, 26), "--muted")], ref: -10 },
      { id: "roc12", title: "Ciclo industrial (XLI/XLP, 12 meses)", now: fmt(roc12Now, 1, { sign: true, unit: " %" }), prev: `antes ${fmt(last(roc12, 2)?.value, 1, { sign: true, unit: " %" })}`, tone: roc12Now < 0 ? "bear" : "bull", act: "Mensual, al cierre de mes", today: roc12Now < 0 ? "Negativo: los industriales llevan un año perdiendo frente a los defensivos." : "Positivo: el ciclo industrial acompaña.", info: INFO.roc12, spark: [sp(tail(roc12, 13), roc12Now < 0 ? "--bear" : "--bull")], ref: 0 },
      { id: "downdx", title: "Value frente a growth (Dow/Nasdaq)", now: `Dow ${fmt(dowFM, 1, { unit: " %" })}`, prev: `Nasdaq 100 ${fmt(ndxFM, 1, { unit: " %" })} desde máx.`, tone: dowFM > ndxFM + 2 ? "bear" : ndxFM > dowFM + 2 ? "bull" : "flat", act: "Diario", today: dowFM > ndxFM + 2 ? "Lidera el value: el dinero huye de las promesas de crecimiento hacia los negocios que ganan hoy." : ndxFM > dowFM + 2 ? "Lidera el Nasdaq: apetito por crecimiento." : "Sin liderazgo claro.", info: INFO.downdx, spark: [sp(weekly(ratio(close("^DJI"), close("^NDX"))).slice(-52), "--bear")] },
    ],
    p4b: [
      ...([["iwmspy", "Pequeñas frente a grandes (IWM/SPY)", ratio(close("IWM"), close("SPY"))], ["cobreoro", "Cobre / oro", ratio(close("HG=F"), close("GC=F"))]] as [string, string, Point[]][]).map(([id, title, s]) => {
        const m1 = change(s, 21) ?? 0, m3 = change(s, 63) ?? 0;
        return { id, title, now: fmt(m1, 1, { sign: true, unit: " %" }), prev: `en 1 mes · 3 meses ${fmt(m3, 1, { sign: true, unit: " %" })}`, tone: (m1 < -3 ? "warn" : m1 > 3 ? "bull" : "flat") as CardTone, act: "Diario", today: id === "iwmspy" ? (m1 > 0 ? "Las pequeñas recuperan terreno: el dinero sale de los gigantes, no del mercado." : "Las pequeñas pierden frente a las grandes: menos apetito por riesgo.") : (m1 < 0 ? "El cobre pierde frente al oro: el mercado rebaja sus expectativas de crecimiento." : "El cobre gana al oro: el mercado espera más crecimiento."), info: INFO[id], spark: [sp(weekly(s).slice(-52), "--flat")] };
      }),
      ...([["dxy", "Dólar (DXY)", "DX-Y.NYB", 63, " "], ["oil", "Petróleo WTI", "CL=F", 21, " $"], ["gold", "Oro", "GC=F", 63, " $"]] as [string, string, string, number, string][]).map(([id, title, sym, n, unit]) => {
        const s = close(sym), c = change(s, n) ?? 0, v = last(s)?.value ?? NaN;
        const tone: CardTone = id === "dxy" ? (c > 2 ? "bear" : c < -2 ? "bull" : "flat") : id === "oil" ? (c < -8 ? "bull" : c > 8 ? "bear" : "flat") : "flat";
        const today = id === "dxy" ? (c > 0 ? "El dólar se fortalece: refugio y Fed más dura." : "El dólar se debilita: alivio para las condiciones financieras.") : id === "oil" ? (c < -8 ? "Cae con fuerza. Si sigue, aliviaría la inflación y daría margen a la Fed." : c > 8 ? "Sube con fuerza: presión sobre la inflación." : "Estable.") : (c < -5 ? "Sin huida al oro: deshace la subida anterior." : c > 5 ? "Sube: demanda de refugio." : "Estable.");
        return { id, title, now: `${fmt(v, id === "gold" ? 0 : 1)}${unit.trim() ? unit : ""}`, prev: `en ${n === 21 ? "1 mes" : "3 meses"} ${fmt(c, 1, { sign: true, unit: " %" })}`, tone, act: "Diario", today, info: INFO[id], spark: [sp(weekly(s).slice(-52), TONE_COLOR[tone])] };
      }),
    ],
    p6: [
      { id: "spx", title: "S&P 500 frente a sus EMA 50 y 200", now: fmt(sNow, 0), prev: `EMA 50 ${fmt(s50, 0)} · EMA 200 ${fmt(s200, 0)}`, tone: priceTone, act: "Diario", today: `${sNow < s200 ? "Por debajo de las dos medias" : sNow < s50 ? "Por debajo de la EMA 50" : "Por encima de sus medias"}, a ${fmt((sNow / spxMax - 1) * 100, 1, { unit: " %" })} del máximo del ${day(spxMaxDate)}.`, info: INFO.spx, spark: [sp(weekly(spxD).slice(-52), TONE_COLOR[priceTone]), sp(weekly(ema(spxD, 50)).slice(-52), "--muted"), sp(weekly(ema(spxD, 200)).slice(-52), "--warn")] },
      { id: "sox", title: "SOX · el líder (semiconductores)", now: fmt(soxNow, 0), prev: "nivel clave 10.500", tone: soxNow < 10500 ? "bear" : "bull", act: "Diario", today: `${fmt(fromMax(sox), 0, { unit: " %" })} desde su máximo y ${soxNow < 10500 ? "por debajo" : "por encima"} de 10.500, el nivel que separa manía de mercado bajista.`, info: INFO.sox, spark: [sp(weekly(sox).slice(-52), soxNow < 10500 ? "--bear" : "--bull")], ref: 10500 },
      { id: "s5fi", title: "% de acciones sobre su media de 50", now: `${fmt(breadth.pct50, 0)} %`, prev: `mínimo ${fmt(breadth.pct50Min, 0)} % el ${day(breadth.pct50MinDate)}`, tone: breadth.pct50 >= 90 ? "bull" : breadth.pct50 <= 20 ? "bear" : "flat", act: `Diario · cálculo propio al ${day(breadth.asOf)}`, today: breadth.pct50 >= 90 ? "Impulso de amplitud: válido solo si la macro da permiso." : "Sin impulso de 20 a 90 todavía.", info: INFO.s5fi, spark: [{ v: breadth.pct50Weekly, c: "--flat" }] },
      { id: "vix", title: "VIX · el miedo", now: fmt(vixNow, 1), prev: `máximo de 1 mes ${fmt(vixMax, 1)}`, tone: sentTone, act: "Diario", today: vixNow > 30 ? "Miedo alto. Un pico no es un suelo por sí solo." : vixMax > 30 ? "El miedo baja sin haber llegado a capitulación." : "Sin miedo extremo.", info: INFO.vix, spark: [sp(weekly(vix).slice(-26), "--flat")] },
    ],
  };

  const gdp = F("A191RL1Q225SBEA"), nfp = toMonthly(F("PAYEMS")), unrate = toMonthly(F("UNRATE")), now = F("GDPNOW");
  const nfpD = nfp.slice(1).map((p, i) => ({ period: p.period, value: (p.value - nfp[i].value) }));
  const retail = ratio(toMonthly(F("RSAFS")), toMonthly(F("CPIAUCSL")));
  const coincident = [
    { label: `PIB ${(() => { const p = last(gdp)?.period ?? ""; const q = Math.floor(Number(p.slice(5, 7)) / 3) + 1; return `${q}.º trim.`; })()}`, value: fmt(last(gdp)?.value, 1, { sign: true, unit: " %" }), note: `antes ${fmt(last(gdp, 2)?.value, 1, { sign: true, unit: " %" })}` },
    { label: "GDPNow (trim. en curso)", value: fmt(last(now)?.value, 1, { sign: true, unit: " %" }), note: "estimación en tiempo real" },
    { label: `Empleo ${month(last(nfpD)?.period)}`, value: fmt(last(nfpD)?.value ? (last(nfpD)!.value) * 1000 : NaN, 0, { sign: true }), note: `antes ${fmt((last(nfpD, 2)?.value ?? NaN) * 1000, 0, { sign: true })}` },
    { label: "Tasa de paro", value: fmt(last(unrate)?.value, 1, { unit: " %" }), note: `antes ${fmt(last(unrate, 2)?.value, 1, { unit: " %" })}` },
    { label: "Ventas reales", value: fmt(change(retail, 1), 1, { sign: true, unit: " %" }), note: `${month(last(retail)?.period)}, en el mes` },
  ];

  const peak = spxMaxDate ?? asOf;
  const sectors = SECTORS.map(([sym, nm]) => { const s = close(sym), p = at(s, peak)?.value; return { sym, name: nm, m1: change(s, 21) ?? 0, m3: change(s, 63) ?? 0, peak: p ? ((last(s)?.value ?? p) / p - 1) * 100 : 0 }; }).sort((a, b) => b.m3 - a.m3);

  const answers: Reading["answers"] = {
    p1: { pill: name, tone: body === "green" ? "bull" : body === "red" ? "bear" : "warn", text: toward ? `desplazándose hacia ${toward}` : "estable en su cuadrante" },
    p2: { pill: gap > 0.25 ? "Subir tipos" : gap < -0.25 ? "Bajar tipos" : "Esperar", tone: gap > 0.25 ? "bear" : gap < -0.25 ? "bull" : "flat", text: `El PCE está ${pceAbove ? "por encima" : "por debajo"} de su media de 10 meses y el bono a 2 años cotiza ${fmt(Math.abs(gap) * 100, 0)} puntos básicos ${gap >= 0 ? "por encima" : "por debajo"} del tipo de la Fed.` },
    p3: { pill: growthTone === "bull" ? "Sí" : growthTone === "bear" ? "No" : "Sí, todavía", tone: growthTone, text: growthTone === "warn" ? "Los datos del presente están bien, pero los adelantados empiezan a girar." : growthTone === "bull" ? "Adelantados y datos del presente acompañan." : "El CLI del G7 gira y los adelantados confirman el deterioro." },
    p4: { pill: sectorsTone === "bear" ? "A lo defensivo y al value" : sectorsTone === "bull" ? "A los cíclicos" : "Sin dirección clara", tone: sectorsTone, text: sectorsTone === "bear" ? "Cuando el dinero se refugia, la tendencia suele ser bajista." : sectorsTone === "bull" ? "Cuando lideran los cíclicos, el mercado apuesta por la economía." : "La rotación todavía no decide." },
    p5: { pill: breadth.m7 < 0 && breadth.rest > 0 ? "Los gigantes soltaron la cuerda" : breadthTone === "bear" ? "El mercado se rompe por dentro" : "Participación normal", tone: breadthTone === "bull" ? "warn" : breadthTone, text: `Desde el techo del ${day(breadth.peak)}, las Magníficas 7 ${fmt(breadth.m7, 1, { sign: true, unit: " %" })} de media y las otras 493 ${fmt(breadth.rest, 1, { sign: true, unit: " %" })}.` },
    p6: { pill: priceTone === "bear" ? ((sWeek ?? 0) > 1 ? "Rebote por debajo de las medias" : "Por debajo de las medias") : priceTone === "warn" ? "Bajo la EMA 50" : "Sobre sus medias", tone: priceTone, text: `El S&P ${fmt(sWeek, 1, { sign: true, unit: " %" })} esta semana; ${sNow < s200 ? "sigue por debajo de su EMA 50 y de su EMA 200" : sNow < s50 ? "por debajo de su EMA 50" : "por encima de sus dos medias"}.` },
  };
  const takes: Reading["takes"] = {
    p1: name === "Boom inflacionario" ? "En esta fase se puede seguir comprado, pero con cuidado y sin apalancamiento agresivo. Si el punto cruza a la izquierda, hacia Estanflación, toca reducir largos." : name === "Boom desinflacionario" ? "La fase de mayor exposición: es donde se busca la tendencia alcista de meses." : name === "Estanflación" ? "Tomar beneficios y reducir largos." : "Liquidez y esperar el suelo.",
    p2: `Mientras el PCE siga por encima de su media de los últimos 10 meses (hoy ${fmt(pceEma, 2, { unit: " %" })}), la Fed no ayuda.`,
    p3: "Los dos indicadores clave son el CLI del G7 (hacia el día 9-12) y la media de 4 semanas de los subsidios (cada jueves). Si giran los dos, la lectura pasa de «posible» a «probable».",
    p4: partial && !total ? "La regla del −10 está a medias: si el otro ratio toca −10, sería la confirmación total: cerrar compras." : total ? "Confirmación total: cerrar compras y estudiar cortos amplios si la macro acompaña." : "La regla del −10 no está activa.",
    p5: "Si las 493 aguantan, es una rotación lenta, como en 2000-2002. Si empiezan a soltar la cuerda (más mínimos, equiponderado a la baja) y el crédito empeora, se parecería a 2008.",
    p6: `Primera señal técnica de cambio: que el S&P cierre por encima de su EMA 200 (${fmt(s200, 0)}) y después de su EMA 50 (${fmt(s50, 0)}).`,
    p7: "Nada de largos agresivos mientras el sesgo sea bajista; preferir value frente a growth; tamaño pequeño y salida definida. La decisión de entrar es tuya.",
  };

  const tk = (label: string, sym: string, digits: number, unit = "") => { const s = close(sym); return { label, value: `${fmt(last(s)?.value, digits)}${unit}`, change: change(s, 1) }; };
  const ticker = [tk("S&P 500", "^GSPC", 0), tk("Nasdaq 100", "^NDX", 0), tk("Dow", "^DJI", 0), tk("VIX", "^VIX", 1),
    { label: "10 años", value: fmt(last(F("DGS10"))?.value, 2, { unit: " %" }), change: null }, { label: "2 años", value: fmt(y2Now, 2, { unit: " %" }), change: null },
    tk("WTI", "CL=F", 1), tk("Oro", "GC=F", 0), tk("Dólar", "DX-Y.NYB", 1)];

  return {
    asOf, fetchedAt: raw.fetchedAt, live, ticker,
    regime: { name, toward, body, x: cur.x, y: cur.y, trail },
    families, verdict: { ...verdict, red, mixed, green, neutral }, sentences: [s1, s2, s3],
    fed: { label: answers.p2.pill, text: fedLine }, cards, coincident, sectors, breadth,
    agenda, answers, takes,
  };
}
