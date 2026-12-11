import type { Reading } from "../compute";

/** Barras de los adelantados (M04): una por indicador, en contra · sin voto · a favor. */
export function LeadMeter({ r }: { r: Reading }) {
  const L = r.lead, n = L.bear.length + L.neutral.length + L.bull.length;
  return <>
    <div className="h-meter" aria-label={`${L.bear.length} de ${n} adelantados en contra, ${L.neutral.length} sin voto, ${L.bull.length} a favor`}>
      {L.bear.map(v => <span key={v.id} className="red" title={v.label} />)}{L.neutral.map(v => <span key={v.id} className="neutral" title={v.label} />)}{L.bull.map(v => <span key={v.id} className="green" title={v.label} />)}
    </div>
    <p className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{n} adelantados: <b style={{ color: "var(--bear)" }}>{L.bear.length} en contra</b> · <b style={{ color: "var(--bull)" }}>{L.bull.length} a favor</b>{L.neutral.length ? <> · {L.neutral.length} sin voto ({L.neutral.map(v => `${v.label.toLowerCase()}: ${v.detail}`).join("; ")})</> : null} · precio: {L.priceNote}</p>
    <ul className="h-leadlist">
      {L.bear.map(v => <li key={v.id} className="bear">{v.label}</li>)}
      {L.bull.map(v => <li key={v.id} className="bull">{v.label}</li>)}
    </ul>
  </>;
}
