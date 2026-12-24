/**
 * Agenda automática del Radar: fechas del calendario oficial de publicaciones de FRED (BLS, BEA, Fed, Census…)
 * y frases escritas con los valores del día. Si no hay calendario, reglas fijas (subsidios cada jueves,
 * empleo el primer viernes). CLI de la OCDE: fecha aproximada. Solo las publicaciones que usa el método.
 */
import type { AgendaItem } from "./content";
import { fmt } from "./math";

/** Identificadores de publicación en FRED (fred/release/dates). */
export const RELEASES: Record<string, number> = { claims: 180, nfp: 50, cpi: 10, pce: 54, gdp: 53, mich: 91, permit: 27 };

/** Reuniones de la Fed (día de la decisión) por si no se puede leer su calendario. Fuente: federalreserve.gov. */
export const FOMC_FALLBACK = ["2026-01-28", "2026-03-18", "2026-04-29", "2026-06-17", "2026-07-29", "2026-09-16", "2026-10-28", "2026-12-09"];

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

/** Días de decisión de la Fed leídos de federalreserve.gov/monetarypolicy/fomccalendars.htm. */
export function parseFomc(html: string): string[] {
  const out: string[] = [];
  const parts = html.split(/(\d{4}) FOMC Meetings/);
  for (let i = 1; i + 1 < parts.length; i += 2) {
    const year = Number(parts[i]), seg = parts[i + 1];
    const months = [...seg.matchAll(/fomc-meeting__month[^>]*>\s*(?:<strong>)?\s*([A-Za-z/]+)/g)].map(m => m[1]);
    const dates = [...seg.matchAll(/fomc-meeting__date[^>]*>\s*([^<]+)/g)].map(m => m[1]);
    months.forEach((mText, k) => {
      const dText = dates[k] ?? "";
      if (/notation|unscheduled|cancel/i.test(dText)) return;
      const d = /(\d{1,2})(?:\s*[-–]\s*(\d{1,2}))?/.exec(dText);
      const names = mText.toLowerCase().split("/").map(x => MONTHS[x.slice(0, 3)]).filter(Boolean);
      if (!d || !names.length) return;
      const day = Number(d[2] ?? d[1]), month = names[names.length > 1 && d[2] && Number(d[2]) < Number(d[1]) ? names.length - 1 : 0];
      if (day >= 1 && day <= 31) out.push(`${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
    });
  }
  return [...new Set(out)].sort();
}
export type Releases = Record<string, string[]>;

export type AgendaCtx = {
  clNow: number; clUp: number; cpiNow: number; cpiEma: number; cpiMax12: number;
  pceNow: number; pceEma: number; gap: number; michNow: number; permitYoY: number;
  /** Último mes publicado del CLI (AAAA-MM): si ya salió el del mes pasado, el próximo es el mes siguiente. */
  cliLast?: string;
};

// Hora de publicación en Nueva York.
const HOUR: Record<string, [number, number]> = { claims: [8, 30], nfp: [8, 30], cpi: [8, 30], pce: [8, 30], gdp: [8, 30], permit: [8, 30], mich: [10, 0], fomc: [14, 0] };

const offsetMin = (tz: string, at: Date) => {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "shortOffset" }).formatToParts(at).find(p => p.type === "timeZoneName")?.value ?? "GMT";
  const m = /GMT([+-])(\d{1,2})(?::(\d{2}))?/.exec(name);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
};

/** Instante (UTC) de una publicación: fecha y hora de Nueva York. */
export function releaseInstant(date: string, hh: number, mm: number): Date {
  const guess = new Date(`${date}T${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00Z`);
  return new Date(guess.getTime() - offsetMin("America/New_York", guess) * 60_000);
}

/** "Jueves 10 dic · 14:30 (Madrid)" a partir de una fecha y una hora de Nueva York. */
export function madridWhen(date: string, hh: number, mm: number): string {
  const utc = releaseInstant(date, hh, mm);
  const day = utc.toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "short", timeZone: "Europe/Madrid" }).replace(",", "").replace(".", "");
  const time = utc.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Madrid" });
  return `${day.charAt(0).toUpperCase()}${day.slice(1)} · ${time} (Madrid)`;
}

const shortDay = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
const monthName = (date: string, back = 1) => { const d = new Date(`${date.slice(0, 7)}-15T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - back); return d.toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" }); };
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Reglas cuando no hay calendario: próximo jueves (subsidios) y primer viernes del mes (empleo). */
export function ruleDates(today: string): Releases {
  const t = new Date(`${today}T12:00:00Z`);
  const thu = new Date(t); thu.setUTCDate(t.getUTCDate() + ((4 - t.getUTCDay() + 7) % 7));
  // Primer viernes; si cae en Año Nuevo, el BLS lo pasa al viernes siguiente.
  const firstFriday = (y: number, m: number) => { const d = new Date(Date.UTC(y, m, 1, 12)); d.setUTCDate(1 + ((5 - d.getUTCDay() + 7) % 7)); if (d.getUTCMonth() === 0 && d.getUTCDate() === 1) d.setUTCDate(8); return d; };
  const ff = firstFriday(t.getUTCFullYear(), t.getUTCMonth()), ff2 = firstFriday(t.getUTCFullYear(), t.getUTCMonth() + 1);
  const thu2 = new Date(thu); thu2.setUTCDate(thu.getUTCDate() + 7);
  // También la siguiente: si la de hoy ya salió, la agenda pasa a esa.
  return { claims: [iso(thu), iso(thu2)], nfp: [iso(ff), iso(ff2)].filter(d => d >= today) };
}

/** Fecha aproximada de la OCDE (hacia el día 10 de cada mes). */
function approxDates(today: string, cliLast?: string) {
  const t = new Date(`${today}T12:00:00Z`), y = t.getUTCFullYear(), m = t.getUTCMonth();
  const prevMonth = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 7);
  const published = !!cliLast && cliLast >= prevMonth;
  const cli = new Date(Date.UTC(y, t.getUTCDate() > 12 || published ? m + 1 : m, 10, 12));
  return { cli: iso(cli) };
}

export function buildAgenda(releases: Releases | undefined, c: AgendaCtx, today: string, max = 8, now = Date.now()): AgendaItem[] {
  const rules = ruleDates(today);
  // Solo lo que aún no ha salido: una publicación de hoy cuya hora ya pasó deja paso a la siguiente.
  const pending = (k: string, d: string) => d > today || (d === today && releaseInstant(d, HOUR[k][0], HOUR[k][1]).getTime() > now);
  const next = (k: string) => [...(releases?.[k] ?? []), ...(rules[k] ?? []), ...(k === "fomc" ? FOMC_FALLBACK : [])].filter(d => d >= today && pending(k, d)).sort()[0];
  const inflHigh = c.cpiNow > c.cpiEma;
  const priced = c.gap > 0.25 ? "más subidas de tipos" : c.gap < -0.25 ? "bajadas de tipos" : "tipos sin cambios";
  const items: AgendaItem[] = [];
  const add = (k: string, title: (d: string) => string, ifs: string[], suffix = "") => {
    const d = next(k);
    if (!d) return;
    const [hh, mm] = HOUR[k];
    items.push({ date: d, when: `${madridWhen(d, hh, mm)}${suffix}`, title: title(d), ifs });
  };

  add("claims", () => "Subsidios por desempleo", [
    `Si la media de 4 semanas (hoy ${fmt(c.clNow, 0)}) sube 3 semanas seguidas → primer aviso de daño en el empleo: la señal de subsidios pasa a votar en contra.${c.clUp > 0 ? ` Lleva ${c.clUp} ${c.clUp === 1 ? "semana" : "semanas"} subiendo.` : ""}`,
    "Si sigue cerca de su mínimo del año → el empleo aguanta; sin cambios.",
  ], " · y cada jueves");
  add("nfp", d => `Empleo de ${monthName(d)} (BLS)`, [
    `Fuerte (más de 150.000)${inflHigh ? " con la inflación sobre su media → más subidas descontadas, el 2 años sube y el Nasdaq sufre." : " → la economía aguanta; bueno para la bolsa si la inflación sigue contenida."}`,
    `Débil (menos de 50.000)${inflHigh ? " con la inflación alta → el régimen se acerca a Estanflación: reducir largos." : " → se descuentan bajadas de tipos; vigilar si es el inicio de una recesión."}`,
  ]);
  add("fomc", () => "Decisión de la Fed", [
    `El bono a 2 años está ${fmt(c.gap * 100, 0, { sign: true })} pb frente al tipo de la Fed: el mercado descuenta ${priced}.`,
    "Lo ya descontado mueve poco: importan la sorpresa y el mensaje para los próximos meses.",
    "Más dura de lo esperado → presión sobre los índices, sobre todo el Nasdaq. Más suave → alivio.",
  ]);
  add("cpi", d => `IPC de ${monthName(d)} (BLS)`, [
    `Por encima de su máximo de 12 meses (${fmt(c.cpiMax12, 2, { unit: " %" })}) y de su media de 10 meses (${fmt(c.cpiEma, 2, { unit: " %" })}) → alarma para cortos de varios meses, si otras familias acompañan.`,
    `Por debajo de su media de 10 meses → primer paso de la fórmula de compra. Último dato: ${fmt(c.cpiNow, 2, { unit: " %" })}.`,
  ]);
  add("pce", d => `PCE de ${monthName(d)} (BEA)`, [
    `Último dato ${fmt(c.pceNow, 2, { unit: " %" })} frente a su media de 10 meses ${fmt(c.pceEma, 2, { unit: " %" })}: ${c.pceNow > c.pceEma ? "si sigue por encima, la Fed no ayuda." : "si se mantiene por debajo, la Fed tiene margen para bajar tipos."}`,
  ]);
  add("gdp", () => "PIB · nueva estimación (BEA)", ["Dato retrasado: confirma lo que anticiparon los adelantados. Importa la revisión del consumo y de la inversión."]);
  add("permit", d => `Permisos de construcción de ${monthName(d)}`, [`Interanual hoy ${fmt(c.permitYoY, 1, { sign: true, unit: " %" })}. Por debajo de −5 % → la construcción se enfría: aviso adelantado para el crecimiento.`]);
  add("mich", d => `Confianza del consumidor de ${monthName(d, 0)} (Michigan)`, [`Hoy ${fmt(c.michNow, 1)}. Por debajo de 55 → consumidor muy pesimista; con el empleo débil, el consumo se frenaría.`]);

  const a = approxDates(today, c.cliLast);
  items.push({ date: a.cli, when: `Hacia el ${shortDay(a.cli)} · fecha aproximada`, title: "CLI de la OCDE (G7 y G20)", ifs: ["G7 cae tras un mes plano → segundo mes sin crecer: el CLI vota en contra (M03) y vuelve el sesgo bajista si no cambia lo demás.", "G7 vuelve a subir → el CLI vota a favor: la economía todavía sostiene la expansión."] });

  return items.sort((x, y) => x.date.localeCompare(y.date)).slice(0, max);
}
