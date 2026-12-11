/** Utilidades numéricas del Radar Cazador. Puras y sin red: se prueban con node --test. */
export type Point = { period: string; value: number };

export const last = <T,>(a: T[], n = 1): T | undefined => a[a.length - n];

/** Media móvil exponencial (misma fórmula que TradingView: span = periodos, adjust = false). */
export function ema(points: Point[], span: number): Point[] {
  const k = 2 / (span + 1); let prev: number | null = null;
  return points.map(p => { prev = prev === null ? p.value : p.value * k + prev * (1 - k); return { period: p.period, value: prev }; });
}

export function sma(points: Point[], n: number): Point[] {
  const out: Point[] = []; let sum = 0;
  points.forEach((p, i) => { sum += p.value; if (i >= n) sum -= points[i - n].value; if (i >= n - 1) out.push({ period: p.period, value: sum / n }); });
  return out;
}

const addMonths = (period: string, months: number) => {
  const [y, m] = period.split("-").map(Number); const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Mensual "AAAA-MM" (acepta "AAAA-MM-DD"). */
export const toMonthly = (points: Point[]): Point[] => {
  const map = new Map<string, number>();
  for (const p of points) map.set(p.period.slice(0, 7), p.value);
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, value]) => ({ period, value }));
};

/**
 * Variación interanual alineada por fecha. Si falta el mes base de hace un año (p. ej. el IPC de oct-2025, que no se
 * publicó por el cierre del Gobierno de EE. UU.) y existen el mes anterior y el siguiente, la base se estima con su
 * media geométrica. Un mes que falta nunca aparece como dato propio.
 */
export function yoyMonthly(points: Point[]): Point[] {
  const m = toMonthly(points); const map = new Map(m.map(p => [p.period, p.value]));
  const baseOf = (period: string) => {
    const b = addMonths(period, -12), v = map.get(b);
    if (v) return v;
    const before = map.get(addMonths(b, -1)), after = map.get(addMonths(b, 1));
    return before && after ? Math.sqrt(before * after) : undefined;
  };
  return m.flatMap(p => { const base = baseOf(p.period); return base ? [{ period: p.period, value: (p.value / base - 1) * 100 }] : []; });
}

/** Último cierre de cada semana (viernes o último día hábil). */
export function weekly(points: Point[]): Point[] {
  const map = new Map<string, Point>();
  for (const p of points) {
    const d = new Date(p.period + "T00:00:00Z"); const day = d.getUTCDay();
    const friday = new Date(d.getTime() + ((5 - day + 7) % 7) * 864e5).toISOString().slice(0, 10);
    map.set(friday, { period: p.period, value: p.value });
  }
  return [...map.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, p]) => p);
}

export function monthEnd(points: Point[]): Point[] {
  const map = new Map<string, Point>();
  for (const p of points) map.set(p.period.slice(0, 7), p);
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
}

/** Tasa de cambio en n periodos (%). */
export function roc(points: Point[], n: number): Point[] {
  return points.slice(n).map((p, i) => ({ period: p.period, value: (p.value / points[i].value - 1) * 100 }));
}

/** Cociente de dos series diarias alineadas por fecha. */
export function ratio(a: Point[], b: Point[]): Point[] {
  const mb = new Map(b.map(p => [p.period, p.value]));
  return a.flatMap(p => { const v = mb.get(p.period); return v ? [{ period: p.period, value: p.value / v }] : []; });
}

/** Cambio (%) entre el último dato y el de hace n observaciones. */
export function change(points: Point[], n: number): number | null {
  const a = last(points), b = points[points.length - 1 - n];
  return a && b ? (a.value / b.value - 1) * 100 : null;
}

/** Diferencia absoluta entre el último dato y el de hace n observaciones. */
export function delta(points: Point[], n: number): number | null {
  const a = last(points), b = points[points.length - 1 - n];
  return a && b ? a.value - b.value : null;
}

/** Valor en o antes de una fecha. */
export function at(points: Point[], period: string): Point | undefined {
  let found: Point | undefined;
  for (const p of points) { if (p.period <= period) found = p; else break; }
  return found;
}

export const tail = (points: Point[], n: number) => points.slice(-n);

export function fmt(v: number | null | undefined, digits = 1, opts: { sign?: boolean; unit?: string } = {}): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return "—";
  // "always": en español los números de 4 cifras no llevan punto por defecto (7297); aquí queremos 7.297.
  const s = Math.abs(v).toLocaleString("es-ES", { minimumFractionDigits: digits, maximumFractionDigits: digits, useGrouping: "always" as unknown as boolean });
  const zero = Number(Math.abs(v).toFixed(digits)) === 0;
  const sign = zero ? "" : v < 0 ? "−" : opts.sign && v > 0 ? "+" : "";
  return `${sign}${s}${opts.unit ?? ""}`;
}
