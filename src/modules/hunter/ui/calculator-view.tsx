"use client";
/** Calculadora AWNexus: conversor de niveles con referencias del día, tamaño de posición y riesgo por régimen. */
import { useMemo, useState, useSyncExternalStore } from "react";
import { REGIME_LIMITS, convertLines, positionSize, type Regime } from "../risk";
import { fmt } from "../math";
import { Balance } from "./balance";
import "./hunter.css";

export type Refs = Record<"SPX" | "QQQ" | "DIA" | "GLD", { date: string; etf: number; index: number; factor: number } | null>;
const CONV = [
  { symbol: "SPX", destination: "US500.cash", unit: "puntos", note: "1 punto del índice = 1 punto del CFD" },
  { symbol: "QQQ", destination: "US100.cash", unit: "puntos", note: "Nasdaq 100 ÷ QQQ, cierres oficiales del mismo día" },
  { symbol: "DIA", destination: "US30.cash", unit: "puntos", note: "Dow ÷ DIA, cierres oficiales del mismo día" },
  { symbol: "GLD", destination: "XAUUSD", unit: "USD/onza", note: "Oro al contado: GLD ÷ onzas de oro por acción (ficha oficial del fondo)" },
] as const;
const INSTRUMENTS: Record<string, { label: string; vpp: number }> = {
  "US500.cash": { label: "US500.cash (S&P 500)", vpp: 1 }, "US100.cash": { label: "US100.cash (Nasdaq 100)", vpp: 1 },
  "US30.cash": { label: "US30.cash (Dow)", vpp: 1 }, XAUUSD: { label: "XAUUSD (oro)", vpp: 100 },
};
const store = { get(k: string) { try { return localStorage.getItem(k); } catch { return null; } }, set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };
const num = (s: string) => { const t = s.trim(); if (!/^\d+(?:[.,]\d+)?$/.test(t) || /^[1-9]\d{0,2}[.,]\d{3}$/.test(t)) return NaN; return Number(t.replace(",", ".")); };
const day = (d?: string) => d ? new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—";

export function CalculatorView({ refs, regime, verdict, bearish }: { refs: Refs; regime: Regime; verdict: string; bearish: boolean }) {
  const factor = (s: keyof Refs) => s === "SPX" ? 1 : refs[s]?.factor ?? NaN;
  const [levels, setLevels] = useState<Record<string, string>>({ SPX: "", QQQ: "", DIA: "", GLD: "" });
  const [paste, setPaste] = useState("");
  const lim = REGIME_LIMITS[regime];
  const [form, setF] = useState({ capital: null as string | null, risk: String(lim.risk), instrument: "US500.cash", side: "long" as "long" | "short", entry: "", stop: "", target: "" });
  const [vppEdit, setVppEdit] = useState<Record<string, string>>({});
  // Capital y valor por punto guardados en este dispositivo (se leen sin efectos, también al volver a la página).
  const noop = () => () => {};
  const storedCapital = useSyncExternalStore(noop, () => store.get("awn-calc-capital"), () => null);
  const storedVpp = useSyncExternalStore(noop, () => store.get(`awn-vpp-${form.instrument}`), () => null);
  const f = { ...form, capital: form.capital ?? storedCapital ?? "200000", vpp: vppEdit[form.instrument] ?? storedVpp ?? String(INSTRUMENTS[form.instrument].vpp) };
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const v = e.target.value;
    if (k === "vpp") { setVppEdit(x => ({ ...x, [form.instrument]: v })); store.set(`awn-vpp-${form.instrument}`, v); return; }
    setF(x => ({ ...x, [k]: v }));
    if (k === "capital") store.set("awn-calc-capital", v);
  };
  const size = positionSize({ capital: num(f.capital), riskPct: num(f.risk), entry: num(f.entry), stop: num(f.stop), target: f.target ? num(f.target) : undefined, valuePerPoint: num(f.vpp), side: f.side });
  const lines = useMemo(() => convertLines(paste, Object.fromEntries(CONV.map(c => [c.symbol, { factor: factor(c.symbol), destination: c.destination }]))), [paste]); // eslint-disable-line react-hooks/exhaustive-deps
  const counter = bearish && f.side === "long";
  const maxRisk = counter ? lim.risk / 2 : lim.risk;

  return <main id="main-content" className="main-content">
    <div className="hunter" style={{ marginTop: 16 }}>
      <section>
        <div><div className="eyebrow">Calculadora AWNexus</div><h1>Niveles, tamaño y riesgo</h1>
          <p className="muted">Referencias del cierre del {day(refs.QQQ?.date)} · se actualizan solas cada día</p></div>
      </section>

      <section aria-labelledby="c1">
        <h2 id="c1">1 · Tu nivel → tu CFD</h2>
        <div className="h-row" data-balance="250">
          {CONV.map(c => { const v = num(levels[c.symbol]), fx = factor(c.symbol), out = Number.isFinite(v) && Number.isFinite(fx) ? v * fx : null;
            return <div key={c.symbol} className="h-card flat">
              <h3>{c.symbol} → {c.destination}</h3>
              <label className="h-act" htmlFor={`lv-${c.symbol}`}>Tu precio en {c.symbol}</label>
              <input id={`lv-${c.symbol}`} className="h-input" inputMode="decimal" autoComplete="off" placeholder="Ej. 600" value={levels[c.symbol]} onChange={e => setLevels(x => ({ ...x, [c.symbol]: e.target.value }))} aria-invalid={levels[c.symbol] !== "" && !Number.isFinite(v)} />
              <div className="h-val"><b>{out === null ? "—" : `≈ ${fmt(out, 2)}`}</b><em>{c.unit}</em></div>
              <p className="h-act">{c.symbol === "SPX" ? c.note : `Factor ${fmt(fx, 4)} · ${c.note}`}</p>
              {levels[c.symbol] !== "" && !Number.isFinite(v) && <p className="h-today" style={{ color: "var(--bear)" }}>Escribe el precio sin separador de miles: 7700 o 7700,25.</p>}
            </div>; })}
        </div>
        <div className="h-panel">
          <label htmlFor="paste"><b>Convertir una lista de niveles de una vez</b> <span className="muted">· una línea por nivel: símbolo, precio y etiqueta</span></label>
          <textarea id="paste" className="h-input" rows={5} placeholder={"QQQ 600 call wall\nSPX 7200 put wall\nGLD 340 gamma flip"} value={paste} onChange={e => setPaste(e.target.value)} />
          {lines.length > 0 && <div className="h-scroll"><table className="h-heat"><thead><tr><th>Línea</th><th>Etiqueta</th><th>CFD</th><th>Nivel</th></tr></thead><tbody>
            {lines.map((l, i) => <tr key={i}><td className="c" style={{ textAlign: "left" }}>{l.symbol ?? "?"} {l.price ?? ""}</td><td style={{ textAlign: "left" }}>{l.label}</td><td>{l.destination || "—"}</td><td className="c">{l.value === null ? <span style={{ color: "var(--bear)" }}>{l.symbol && !["SPX", "QQQ", "DIA", "GLD"].includes(l.symbol) ? "símbolo no admitido" : "revisar"}</span> : fmt(l.value, 2)}</td></tr>)}
          </tbody></table></div>}
        </div>
      </section>

      <section aria-labelledby="c2">
        <h2 id="c2">2 · Tamaño de la posición</h2>
        <div className="h-answer">
          <span className="lbl">Riesgo sugerido por el radar</span>
          <p className="big"><span className="h-pill warn">{regime}</span> <span className={`h-pill ${bearish ? "bear" : "flat"}`}>{verdict}</span></p>
          <p>Máximo <b className="mono">{fmt(maxRisk, 1)} %</b> por operación y <b className="mono">{fmt(lim.leverage, 1)}×</b> de exposición total. {bearish ? (counter ? "Comprar con sesgo bajista es ir contra la tendencia: el riesgo máximo se reduce a la mitad." : "Con sesgo bajista, la venta va a favor de la tesis: vender rebotes, con el stop por encima de la media que hace de techo.") : lim.note}</p>
        </div>
        <div className="h-row" data-balance="300">
          <div className="h-panel calc-form">
            <label>Capital (USD)<input className="h-input" inputMode="decimal" value={f.capital} onChange={set("capital")} /></label>
            <label>Riesgo por operación (%)<input className="h-input" inputMode="decimal" value={f.risk} onChange={set("risk")} /></label>
            <label>Instrumento<select className="h-input" value={f.instrument} onChange={set("instrument")}>{Object.entries(INSTRUMENTS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></label>
            <label>Dirección<select className="h-input" value={f.side} onChange={set("side")}><option value="long">Compra</option><option value="short">Venta</option></select></label>
            <label>Entrada<input className="h-input" inputMode="decimal" value={f.entry} onChange={set("entry")} placeholder="Ej. 7300" /></label>
            <label>Stop<input className="h-input" inputMode="decimal" value={f.stop} onChange={set("stop")} placeholder="Ej. 7050" /></label>
            <label>Objetivo (opcional)<input className="h-input" inputMode="decimal" value={f.target} onChange={set("target")} placeholder="Ej. 7800" /></label>
            <label>Valor por punto por lote (USD)<input className="h-input" inputMode="decimal" value={f.vpp} onChange={set("vpp")} /><span className="h-act">Compruébalo en MT5: especificación del símbolo. Se guarda en este dispositivo.</span></label>
          </div>
          <div className="h-panel" aria-live="polite">
            {!("lots" in size) ? <p className="muted">{size.error}</p> : <>
              <div className="h-val"><b>{fmt(size.lots, 2)} lotes</b><em>{f.instrument}</em></div>
              <div className="c-drow"><span>Dinero en riesgo</span><b>{fmt(size.riskMoney, 0)} $</b></div>
              <div className="c-drow"><span>Distancia al stop</span><b>{fmt(size.distance, 2)} · {fmt(size.distancePct, 2)} %</b></div>
              <div className="c-drow"><span>Exposición total</span><b>{fmt(size.nominal, 0)} $</b></div>
              <div className="c-drow"><span>Apalancamiento real</span><b className={size.leverage > lim.leverage ? "bear" : "bull"}>{fmt(size.leverage, 2)}×</b></div>
              {size.rr !== null && <div className="c-drow"><span>Riesgo/beneficio</span><b className={size.rr >= 2 ? "bull" : "warn"}>1 : {fmt(size.rr, 1)}</b><small>Beneficio en el objetivo: {fmt(size.reward, 0)} $</small></div>}
              {num(f.risk) > maxRisk && <p className="h-today" style={{ color: "var(--bear)" }}>Arriesgas {fmt(num(f.risk), 1)} %: por encima del máximo de {fmt(maxRisk, 1)} % para esta fase.</p>}
              {size.leverage > lim.leverage && <p className="h-today" style={{ color: "var(--bear)" }}>La exposición supera {fmt(lim.leverage, 1)}× el capital: reduce el tamaño o aleja la entrada del stop.</p>}
              {size.lots === 0 && <p className="h-today" style={{ color: "var(--warn)" }}>Con este stop el tamaño queda por debajo de 0,01 lotes.</p>}
            </>}
          </div>
        </div>
      </section>

      <details className="h-panel">
        <summary><b>Cómo se calcula</b></summary>
        <p>Conversor: tu nivel × (índice ÷ ETF) con los cierres del mismo día, que se actualizan solos. SPX pasa a US500.cash punto a punto. El CFD puede diferir unos puntos del índice; úsalo como referencia de nivel, no como precio exacto de ejecución.</p>
        <p>Tamaño: lotes = (capital × riesgo %) ÷ (distancia al stop × valor por punto por lote), redondeado hacia abajo a 0,01. Exposición = lotes × entrada × valor por punto.</p>
        <p className="muted">Herramienta de cálculo; no ejecuta operaciones ni es asesoramiento financiero.</p>
      </details>
    </div>
    <Balance />
  </main>;
}
