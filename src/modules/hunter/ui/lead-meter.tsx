import type { Reading } from "../compute";

const SHORT: Record<string, string> = { y2: "2 años vs Fed", curve: "Curva 10-2", clig7: "CLI G7", permit: "Permisos", claims: "Subsidios", retail: "Ventas reales", capgoods: "Pedidos", m1: "M1 real", roc12: "XLY/XLP 12m" };

/** Los adelantados que votan (M01 · M02 · M04) en barras verticales: en contra hacia abajo (rojo), a favor hacia arriba (verde), sin voto en gris. */
export function LeadMeter({ r }: { r: Reading }) {
  const L = r.lead, n = L.bear.length + L.neutral.length + L.bull.length;
  const cols = [...L.bear.map(v => ({ v, side: "bear" as const })), ...L.neutral.map(v => ({ v, side: "flat" as const })), ...L.bull.map(v => ({ v, side: "bull" as const }))];
  return <>
    <div className="h-vbars" role="img" aria-label={`${L.bear.length} de ${n} adelantados en contra, ${L.neutral.length} sin voto, ${L.bull.length} a favor`}>
      <span className="h-vbars-up">A favor</span><span className="h-vbars-down">En contra</span>
      {cols.map(({ v, side }) => <div key={v.id} className={`h-vbar ${side}`} title={`${v.label}: ${v.detail} · ${v.source}`}>
        <div className="top">{side === "bull" && <i />}</div>
        <div className="bottom">{side === "bear" && <i />}{side === "flat" && <s />}</div>
        <small>{SHORT[v.id] ?? v.label}</small>
      </div>)}
    </div>
    <p className={`h-filter ${L.filter.on ? "on" : ""}`}>{L.filter.text}</p>
    <p className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{n} adelantados: <b style={{ color: "var(--bear)" }}>{L.bear.length} en contra</b> · <b style={{ color: "var(--bull)" }}>{L.bull.length} a favor</b>{L.neutral.length ? <> · {L.neutral.length} sin voto ({L.neutral.map(v => `${v.label.toLowerCase()}: ${v.detail}`).join("; ")})</> : null} · precio: {L.priceNote}</p>
  </>;
}
