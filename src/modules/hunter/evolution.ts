/**
 * Evolución del radar: qué ha cambiado, qué no, y si suma a la tesis alcista o a la bajista.
 * Reconstruye la lectura de días pasados con los datos que ya se conocían ese día
 * (cada serie con su retraso de publicación) y compara estados. Puro: sin red ni almacenamiento.
 */
import { computeReading, type Breadth, type CardTone, type FamilyTone, type Raw, type Reading } from "./compute";
import { at, type Point } from "./math";

/** Días desde la fecha de la observación hasta que se publica (aprox.). */
const LAG: Record<string, number> = {
  PCEPI: 58, PCEPILFE: 58, CPIAUCNS: 43, CPIAUCSL: 43, CORESTICKM159SFRBATL: 43, PERMIT: 48, UMCSENT: 27,
  NEWORDER: 55, M1REAL: 55, PAYEMS: 36, UNRATE: 36, RSAFS: 45, A191RL1Q225SBEA: 120, IC4WSA: 5,
  DGS2: 1, DGS10: 1, T10Y2Y: 1, DFEDTARU: 0,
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

export type Change = { kind: "family" | "step" | "card" | "event"; label: string; from: string; to: string; effect: "bull" | "bear" };
export type Evolution = {
  since: string; changes: Change[]; steady: string[]; timeline: { date: string; changes: Change[] }[];
  /** Frente a la sesión anterior: qué ha cambiado desde ayer y si el resumen se mantiene. */
  daily: { since: string; changes: Change[]; sameVerdict: boolean; sameRegime: boolean; verdictBefore: string; regimeBefore: string };
};

const pct = (v: number) => (Math.round(v * 100) / 100).toLocaleString("es-ES", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const FAM: Record<FamilyTone, [number, string]> = { red: [0, "en contra"], mixed: [1, "en alerta"], neutral: [2, "neutral"], green: [3, "a favor"] };
const CARD: Record<CardTone, [number, string]> = { bear: [0, "en contra"], warn: [1, "en alerta"], flat: [2, "neutral"], bull: [3, "a favor"] };

/** Diferencias entre dos lecturas. `effect`: a qué tesis da fuerza el cambio. */
export function diffReadings(before: Reading, now: Reading): Change[] {
  const out: Change[] = [];
  for (const f of now.families) {
    const b = before.families.find(x => x.id === f.id);
    if (b && b.tone !== f.tone) out.push({ kind: "family", label: f.name, from: FAM[b.tone][1], to: FAM[f.tone][1], effect: FAM[f.tone][0] > FAM[b.tone][0] ? "bull" : "bear" });
  }
  // Decisión de la Fed: se cuenta como suceso aunque no cambie el tono de ninguna familia.
  if (Number.isFinite(before.fedRate) && Number.isFinite(now.fedRate) && before.fedRate !== now.fedRate) {
    const up = now.fedRate > before.fedRate, range = (u: number) => `${pct(u - 0.25)}–${pct(u)} %`;
    out.push({ kind: "event", label: up ? "La Fed sube los tipos" : "La Fed baja los tipos", from: range(before.fedRate), to: range(now.fedRate), effect: up ? "bear" : "bull" });
  }
  // Pasos de las fórmulas (M20), con el grupo al que pertenecen para que la frase se entienda sola.
  const steps = (r: Reading) => [
    ...r.formulas.buy.map(s => ({ ...s, side: "bull" as const, group: "Paso de compra" })), ...r.formulas.buyBoost.map(s => ({ ...s, side: "bull" as const, group: "Refuerzo de compra" })),
    { ...r.formulas.buyFilter, side: "bear" as const, group: "Filtro de compra" }, ...r.formulas.sell.map(s => ({ ...s, side: "bear" as const, group: "Señal bajista" })), { ...r.formulas.confirm, side: "bear" as const, group: "Confirmación bajista" },
  ];
  const prev = new Map(steps(before).map(s => [s.id, s.ok]));
  for (const s of steps(now)) {
    const was = prev.get(s.id);
    if (was === undefined || was === s.ok) continue;
    out.push({ kind: "step", label: `${s.group} · ${s.label.replace(/^Filtro:\s*/i, "")}`, from: "", to: s.ok ? "ahora se cumple" : "ya no se cumple", effect: s.ok === (s.side === "bull") ? "bull" : "bear" });
  }
  // Rotación diaria: el cambio de alerta cuenta como suceso.
  if (before.rotation && now.rotation && before.rotation.alert.title !== now.rotation.alert.title) out.push({ kind: "event", label: `Rotación XLY/XLP (5 sesiones)`, from: before.rotation.alert.title.replace(/^Alerta: /, ""), to: now.rotation.alert.title.replace(/^Alerta: /, ""), effect: now.rotation.alert.tone === "bull" || (before.rotation.alert.tone === "bear" && now.rotation.alert.tone !== "bear") ? "bull" : "bear" });
  // Las tarjetas ocultas (lentas) y las diarias de precio no se cuentan: las primeras viven en las fórmulas y las segundas en la alerta de rotación.
  const DAILY = new Set(["xly", "xlp", "xlfxlp"]);
  const cards = (r: Reading) => Object.values(r.cards).flat().filter(c => !c.hidden && !DAILY.has(c.id));
  const prevCards = new Map(cards(before).map(c => [c.id, c.tone]));
  for (const c of cards(now)) {
    const t = prevCards.get(c.id);
    if (t && t !== c.tone) out.push({ kind: "card", label: c.title, from: CARD[t][1], to: CARD[c.tone][1], effect: CARD[c.tone][0] > CARD[t][0] ? "bull" : "bear" });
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
  const steady = now.families.filter(f => before.families.find(x => x.id === f.id)?.tone === f.tone).map(f => f.name);
  const fridays = fridaysBefore(today, weeks);
  const snaps = fridays.map(d => ({ date: d, r: at(d) }));
  const timeline = [{ date: today, changes: diffReadings(snaps[0].r, now) }, ...snaps.slice(0, -1).map((s, i) => ({ date: s.date, changes: diffReadings(snaps[i + 1].r, s.r) }))]
    .filter(t => t.changes.length);
  const prevSession = [...(raw.yahoo["^GSPC"] ?? [])].reverse().find(p => p.period < today)?.period ?? addDays(today, -1);
  const y = at(prevSession);
  const daily = { since: prevSession, changes: diffReadings(y, now), sameVerdict: y.verdict.label === now.verdict.label, sameRegime: y.regime.name === now.regime.name, verdictBefore: y.verdict.label, regimeBefore: y.regime.name };
  return { since: weekAgo, changes, steady, timeline, daily };
}
