"use client";
/** Cerebro: la misma lectura del Radar en forma de gráfico, a pantalla completa. */
import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import type { Card, Reading } from "../compute";
import { Quadrant } from "./charts";
import { LeadMeter } from "./lead-meter";
import "./hunter.css";

const BrainScene = dynamic(() => import("../../annienexus/brain-scene").then(m => m.BrainScene), { ssr: false, loading: () => <div className="brain-canvas-wrap"><p className="canvas-status">Preparando cerebro 3D…</p></div> });

// Orden de las venas del modelo 3D: 0-2 son las ramas principales.
const ORDER = ["inflation", "growth", "bonds", "sectors", "price", "breadth", "sentiment"];
const GROUPS: [Reading["families"][number]["tone"], string, string][] = [["red", "En contra", "var(--bear)"], ["mixed", "En alerta", "var(--warn)"], ["green", "A favor", "var(--bull)"], ["neutral", "Neutral", "var(--flat)"]];
const CARDS: Record<string, (r: Reading) => Card[]> = {
  inflation: r => r.cards.p2.filter(c => c.id !== "y2"),
  growth: r => [...r.cards.p3.filter(c => ["clig7", "clig20", "uscli", "claims", "permit", "mich", "capgoods", "m1"].includes(c.id)), ...r.cards.p3c],
  bonds: r => [r.cards.p2.find(c => c.id === "y2")!, ...r.cards.p3.filter(c => c.id === "curve")],
  sectors: r => r.cards.p4,
  price: r => r.cards.p6.filter(c => ["spx", "ndx", "dji", "sox"].includes(c.id)),
  breadth: r => r.cards.p6.filter(c => c.id === "s5fi"),
  sentiment: r => r.cards.p6.filter(c => c.id === "vix"),
};

export function CerebroView({ r }: { r: Reading }) {
  const [selected, setSelected] = useState("inflation");
  const fam = r.families.find(f => f.id === selected)!;
  // Color del cuerpo: el cuadrante matizado por el veredicto. Amarillo + sesgo bajista = naranja; alta convicción o cuadrante rojo = rojo.
  const bodyColor = r.verdict.tone === "bear" ? (r.regime.body === "red" || r.verdict.label.includes("alta convicción") || r.verdict.label.includes("confirmada") ? "#fa6978" : r.regime.body === "mixed" ? "#f2874f" : undefined)
    : r.verdict.tone === "bull" && r.regime.body === "mixed" ? "#b9cf63" : undefined;
  const visual = useMemo(() => ({ body: r.regime.body, bodyColor, veins: [...ORDER.map(id => r.families.find(f => f.id === id)!.tone), "neutral" as const] }), [r, bodyColor]);
  const rows = CARDS[selected](r).filter(Boolean);
  const b = r.breadth;
  return <main id="main-content" className="main-content">
    <div className="cerebro">
      <div className="col">
        <div className="h-panel c-state">
          <span className="eyebrow">Cerebro · Estados Unidos</span>
          <b>{r.regime.name}{r.regime.toward ? ` → ${r.regime.toward}` : ""}</b>
          <p className="big"><span className={`h-pill ${r.verdict.tone}`}>{r.verdict.label}</span> {r.verdict.sub && <span className="h-pill warn">{r.verdict.sub}</span>}</p>
          <LeadMeter r={r} />
        </div>
        <div className="h-panel"><span className="eyebrow">Nuestra tesis</span>{r.sentences.map((s, i) => <p key={i}>{s}</p>)}</div>
        <div className="h-panel"><span className="eyebrow">Régimen · últimos 12 meses</span><Quadrant regime={r.regime} compact /></div>
        <div className="h-panel"><span className="eyebrow">Qué cambiaría la tesis</span>
          <p><span className="h-pill bear">Confirmaría</span> CLI G7 dos meses sin crecer y cayendo (M03) · XLF/XLP en −10 · curva 10Y−2Y en 0 · subsidios subiendo 3 semanas.</p>
          <p><span className="h-pill bull">Anularía</span> PCE bajo su media · 2 años girando a la baja · impulso de amplitud 20→90 · XLY/XLP sobre sus dos EMA.</p>
        </div>
      </div>
      <div className="stage">
        <BrainScene visual={visual} channel={ORDER.indexOf(selected)} paused={false} resetToken={0} turn={0} />
      </div>
      <div className="col">
        <div className="h-panel" style={{ gap: 4 }}>
          {GROUPS.map(([tone, label, color]) => { const list = r.families.filter(f => f.tone === tone); return list.length ? <div key={tone} style={{ display: "grid", gap: 2 }}>
            <p className="c-grp" style={{ color }}>{label}</p>
            {list.map(f => <button key={f.id} className="c-fam" aria-pressed={selected === f.id} onClick={() => setSelected(f.id)}><i style={{ background: color }} />{f.name}<small>{f.note}</small></button>)}
          </div> : null; })}
        </div>
        <div className="h-panel" aria-live="polite">
          <span className="eyebrow">Familia seleccionada</span>
          <h3 style={{ color: { red: "var(--bear)", mixed: "var(--warn)", green: "var(--bull)", neutral: "var(--flat)" }[fam.tone] }}>{fam.name}</h3>
          <p className="muted">{fam.note}</p>
          {selected === "breadth" && <>
            <div className="c-drow"><span>Magníficas 7 desde el techo</span><b className={b.m7 < 0 ? "bear" : "bull"}>{b.m7.toFixed(1).replace(".", ",")} %</b></div>
            <div className="c-drow"><span>Las otras 493</span><b className={b.rest < 0 ? "bear" : "bull"}>{b.rest > 0 ? "+" : ""}{b.rest.toFixed(1).replace(".", ",")} %</b></div>
            <div className="c-drow"><span>Mínimos de 1 año (última semana)</span><b className={(b.newhl.l.at(-1) ?? 0) > 100 ? "bear" : "bull"}>{b.newhl.l.at(-1)}</b></div>
          </>}
          {rows.map(c => <div key={c.id} className="c-drow"><span>{c.title}</span><b className={c.tone}>{c.now}</b><small>{c.prev}</small></div>)}
        </div>
      </div>
    </div>
  </main>;
}
