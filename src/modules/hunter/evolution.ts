/**
 * Evolución del radar: qué ha cambiado, qué no, y si suma a la tesis alcista o a la bajista.
 * Reconstruye la lectura de días pasados con los datos que ya se conocían ese día
 * (cada serie con su retraso de publicación) y compara estados. Puro: sin red ni almacenamiento.
 */
import { computeReading, type Breadth, type Raw, type Reading } from "./compute";
import { at, type Point } from "./math";

/** Días desde la fecha de la observación hasta que se publica (aprox.). */
const LAG: Record<string, number> = {
  PCEPI: 58, PCEPILFE: 58, CPIAUCNS: 43, CPIAUCSL: 43, CORESTICKM159SFRBATL: 43, PERMIT: 48, UMCSENT: 27,
  NEWORDER: 55, M1REAL: 55, PAYEMS: 36, UNRATE: 36, RSAFS: 45, A191RL1Q225SBEA: 120, IC4WSA: 5,
  DGS2: 1, DGS10: 1, T10Y2Y: 1, DFEDTARU: 0, BAA10Y: 1, TEMPHELPS: 36, DRTSCILM: 45, T10Y3M: 1, NFCI: 7, HTRUCKSSAAR: 35,
};
const CLI_LAG = 40;
const addDays = (date: string, d: number) => new Date(Date.parse(`${date.length === 7 ? `${date}-01` : date}T00:00:00Z`) + d * 864e5).toISOString().slice(0, 10);
/** Lo publicado hasta `date`: si sabemos el día en que se vio el dato, ese; si no, el retraso habitual. */
const known = (points: Point[], date: string, lag: number, seen?: Record<string, string>) =>
  points.filter(p => (seen?.[p.period] ?? addDays(p.period, lag)) <= date);

/** Las series tal como se conocían el día `date`. */
export function knownOn(raw: Raw, date: string): Raw {
  const map = (o: Record<string, Point[]>, lag: (k: string) => number) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, known(v, date, lag(k))]));
  return {
    fetchedAt: `${date}T21:00:00.000Z`,
    fred: Object.fromEntries(Object.entries(raw.fred).map(([k, v]) => [k, known(v, date, LAG[k] ?? 45, raw.seen?.[`fred:${k}`])])),
    yahoo: map(raw.yahoo, () => 0),
    cli: { G7: known(raw.cli.G7, date, CLI_LAG, raw.seen?.["cli:G7"]), G20: known(raw.cli.G20, date, CLI_LAG, raw.seen?.["cli:G20"]), USA: known(raw.cli.USA, date, CLI_LAG, raw.seen?.["cli:USA"]) },
    seen: raw.seen,
    releases: raw.releases,
  };
}

/** La amplitud tal como estaba el día `date` (con las series diarias que guarda el cálculo de la cuerda). */
export function breadthOn(b: Breadth, date: string): Breadth {
  if (date >= b.asOf) return b;
  const out: Breadth = { ...b, newhl: { d: [], h: [], l: [] } };
  b.newhl.d.forEach((d, i) => { if (d <= date) { out.newhl.d.push(d); out.newhl.h.push(b.newhl.h[i]); out.newhl.l.push(b.newhl.l[i]); } });
  if (b.pct50Daily) {
    const pts = b.pct50Daily.d.map((d, i) => ({ period: d, value: b.pct50Daily!.v[i] })).filter(p => p.period <= date);
    const p = at(pts, date);
    if (p) {
      out.pct50 = p.value;
      const win = pts.slice(-63), min = win.reduce((m, x) => x.value < m.value ? x : m, win[0]);
      out.pct50Min = min.value; out.pct50MinDate = min.period;
    }
  }
  if (b.impulses) out.impulses = b.impulses.filter(([, hit]) => hit <= date);
  if (b.cum) {
    const idx = b.cum.d.reduce((k, d, i) => d <= date ? i : k, -1);
    if (idx >= 0) {
      const side = (i: number) => b.cum!.line[i] > b.cum!.ma[i];
      let j = idx; while (j > 0 && side(j - 1) === side(idx)) j--;
      out.cum = { ...b.cum, above: side(idx), since: b.cum.d[j] };
    }
  }
  return out;
}

export type Change = { kind: "signal" | "verdict" | "step" | "event"; label: string; from: string; to: string; effect: "bull" | "bear" };
export type Evolution = {
  since: string; changes: Change[]; steady: string[]; timeline: { date: string; changes: Change[] }[];
  /** Frente a la sesión anterior: qué ha cambiado desde ayer y si el resumen se mantiene. */
  daily: { since: string; changes: Change[]; sameVerdict: boolean; sameRegime: boolean; verdictBefore: string; regimeBefore: string };
};

const pct = (v: number) => (Math.round(v * 100) / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Diferencias entre dos lecturas: lo que decide (veredicto y las 9 señales) y lo que lo rodea. `effect`: a qué tesis da fuerza. */
export function diffReadings(before: Reading, now: Reading): Change[] {
  const out: Change[] = [];
  const rank = (t: string) => ({ bear: 0, warn: 1, flat: 2, bull: 3 } as Record<string, number>)[t] ?? 2;
  // 1. Veredicto.
  const vb = `${before.verdict.label}${before.verdict.sub ? ` · ${before.verdict.sub}` : ""}`, vn = `${now.verdict.label}${now.verdict.sub ? ` · ${now.verdict.sub}` : ""}`;
  if (before.verdict.label !== now.verdict.label) out.push({ kind: "verdict", label: "Veredicto", from: vb, to: vn, effect: rank(now.verdict.tone) >= rank(before.verdict.tone) ? "bull" : "bear" });
  // 2. Las señales que votan.
  const S = (r: Reading) => r.lead?.sides ?? {};
  const word = (x: "bear" | "bull" | null | undefined) => x === "bull" ? "a favor" : x === "bear" ? "en contra" : "sin voto";
  const val = (x: "bear" | "bull" | null | undefined) => x === "bull" ? 1 : x === "bear" ? -1 : 0;
  for (const [id, n] of Object.entries(S(now))) {
    const b = S(before)[id];
    if (!b || b.side === n.side) continue;
    out.push({ kind: "signal", label: `Señal · ${n.label}`, from: word(b.side), to: word(n.side), effect: val(n.side) > val(b.side) ? "bull" : "bear" });
  }
  // 3. Filtro de inflación.
  if (before.lead && now.lead && before.lead.filter.on !== now.lead.filter.on) out.push({ kind: "event", label: "Filtro de inflación", from: before.lead.filter.on ? "activo" : "inactivo", to: now.lead.filter.on ? "activo: las señales a favor no cuentan" : "inactivo: cuentan las dos direcciones", effect: now.lead.filter.on ? "bear" : "bull" });
  // 4. Precio frente a sus medias.
  if (before.lead && now.lead && before.lead.price !== now.lead.price) { const w = (p: string) => p === "bear" ? "bajo sus medias" : p === "bull" ? "sobre sus medias" : "entre medias"; out.push({ kind: "event", label: "Precio (SPX)", from: w(before.lead.price), to: w(now.lead.price), effect: rank(now.lead.price) > rank(before.lead.price) ? "bull" : "bear" }); }
  // 5. Fase del ciclo.
  if (before.phase && now.phase && (before.phase.n !== now.phase.n || before.phase.state !== now.phase.state)) out.push({ kind: "event", label: "Fase del ciclo", from: `${before.phase.n} · ${before.phase.state}`, to: `${now.phase.n} · ${now.phase.state}`, effect: now.phase.n === 1 || now.phase.n === 2 && before.phase.n > 2 ? "bull" : "bear" });
  // 6. Decisión de la Fed.
  if (Number.isFinite(before.fedRate) && Number.isFinite(now.fedRate) && before.fedRate !== now.fedRate) {
    const up = now.fedRate > before.fedRate, range = (u: number) => `${pct(u - 0.25)}–${pct(u)} %`;
    out.push({ kind: "event", label: up ? "La Fed sube los tipos" : "La Fed baja los tipos", from: range(before.fedRate), to: range(now.fedRate), effect: up ? "bear" : "bull" });
  }
  // 7. Termómetros: rotación, SOX y petróleo.
  for (const g of now.lead?.gauges ?? []) {
    const b = before.lead?.gauges?.find(x => x.id === g.id);
    if (b && b.state !== g.state) out.push({ kind: "event", label: `Termómetro · ${g.title}`, from: b.state, to: g.state, effect: rank(g.tone) >= rank(b.tone) ? "bull" : "bear" });
  }
  // 8. Pasos de las fórmulas del M20 (el filtro ya va en el punto 3).
  const steps = (r: Reading) => [
    ...r.formulas.buy.map(s => ({ ...s, side: "bull" as const, group: "Paso de compra" })), ...r.formulas.buyBoost.map(s => ({ ...s, side: "bull" as const, group: "Refuerzo de compra" })),
    ...r.formulas.sell.map(s => ({ ...s, side: "bear" as const, group: "Señal bajista" })), { ...r.formulas.confirm, side: "bear" as const, group: "Confirmación bajista" },
  ];
  const prev = new Map(steps(before).map(s => [s.id, s.ok]));
  for (const s of steps(now)) {
    const was = prev.get(s.id);
    if (was === undefined || was === s.ok) continue;
    out.push({ kind: "step", label: `${s.group} · ${s.label}`, from: "", to: s.ok ? "ahora se cumple" : "ya no se cumple", effect: s.ok === (s.side === "bull") ? "bull" : "bear" });
  }
  return out;
}

/** Viernes (cierre semanal) anteriores a `date`, del más reciente al más antiguo. */
export function fridaysBefore(date: string, n: number): string[] {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 2) % 7 || 7));
  return Array.from({ length: n }, (_, i) => new Date(d.getTime() - i * 7 * 864e5).toISOString().slice(0, 10));
}

/** Cambios de la última semana y línea de evidencia de las últimas `weeks` semanas. */
export function evolution(raw: Raw, breadth: Breadth, now: Reading, weeks = 8): Evolution {
  const today = now.asOf;
  const weekAgo = addDays(today, -7);
  const at = (date: string) => computeReading(knownOn(raw, date), breadthOn(breadth, date), true);
  const before = at(weekAgo);
  const changes = diffReadings(before, now);
  const steady = Object.entries(now.lead?.sides ?? {}).filter(([id, v]) => before.lead?.sides?.[id]?.side === v.side).map(([, v]) => v.label);
  const fridays = fridaysBefore(today, weeks);
  const snaps = fridays.map(d => ({ date: d, r: at(d) }));
  const timeline = [{ date: today, changes: diffReadings(snaps[0].r, now) }, ...snaps.slice(0, -1).map((s, i) => ({ date: s.date, changes: diffReadings(snaps[i + 1].r, s.r) }))]
    .filter(t => t.changes.length);
  const prevSession = [...(raw.yahoo["^GSPC"] ?? [])].reverse().find(p => p.period < today)?.period ?? addDays(today, -1);
  const y = at(prevSession);
  const daily = { since: prevSession, changes: diffReadings(y, now), sameVerdict: y.verdict.label === now.verdict.label, sameRegime: y.regime.name === now.regime.name, verdictBefore: y.verdict.label, regimeBefore: y.regime.name };
  return { since: weekAgo, changes, steady, timeline, daily };
}
