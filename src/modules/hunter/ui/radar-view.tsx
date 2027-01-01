import Link from "next/link";
import type { Card, Reading, Step } from "../compute";
import type { Change } from "../evolution";
import { fmt } from "../math";
import { Bars, Dial, Quadrant, Sparkline } from "./charts";
import { Balance } from "./balance";
import { LeadMeter } from "./lead-meter";
import { INFO } from "../content";
import "./hunter.css";
const INFO_FIN = [...INFO.xlfxlp, ...INFO.roc5].map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>);
const INFO_ROT = INFO.rotation.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>);

const TONE_LABEL = { bull: "Bueno para la bolsa", bear: "Malo para la bolsa", warn: "Alerta", flat: "Neutral" } as const;
const FAM_TONE = { red: "bear", mixed: "warn", green: "bull", neutral: "flat" } as const;
const FAM_LABEL = { red: "En contra", mixed: "Alerta", green: "A favor", neutral: "Neutral" } as const;

const madrid = (iso: string) => new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const longDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function InfoCard({ c, votes = false }: { c: Card; votes?: boolean }) {
  return <article className={`h-card ${c.tone}`}>
    <h3>{votes && <span className="h-votes" title="Vota en el veredicto">● </span>}{c.title}</h3>
    <details className="h-info"><summary aria-label={`Qué es ${c.title}`}>i</summary>
      <dl className="x">{c.info.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>)}</dl>
    </details>
    <div className="h-val"><b>{c.now}</b><em>{c.prev}</em></div>
    <span className={`h-pill ${c.tone}`} style={{ justifySelf: "start" }}>{TONE_LABEL[c.tone]}</span>
    <span className="h-act">⟳ {c.act}</span>
    {c.spark && <Sparkline series={c.spark} refLine={c.ref} label={c.title} />}
    <p className="h-today">{c.today}</p>
  </article>;
}

const shortDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");

/** M04: adelantados uno a uno, a favor y en contra, con la regla de los 3 alineados. */
const monthLabel = (ym?: string) => ym ? new Date(`${ym}-15T00:00:00Z`).toLocaleDateString("es-ES", { month: "long", year: "numeric", timeZone: "UTC" }) : "—";
/** Cuándo llega el siguiente punto del reloj: el CLI (OCDE) y el IPC del mes siguiente al último punto. */
function nextPoint(r: Reading) {
  const ym = r.regime.trail.at(-1)?.d; if (!ym) return "";
  const nd = new Date(`${ym}-15T00:00:00Z`); nd.setUTCMonth(nd.getUTCMonth() + 1);
  const mes = nd.toLocaleDateString("es-ES", { month: "long", timeZone: "UTC" });
  const when = (re: RegExp) => r.agenda.find(a => re.test(a.title))?.when.split(" · ")[0].replace(/^Hacia el /, "hacia el ");
  const cli = when(/CLI/), cpi = when(/^IPC/);
  return `El punto de ${mes} llegará con el CLI${cli ? ` (${cli.toLowerCase()})` : ""} y el IPC de ${mes}${cpi ? ` (${cpi.toLowerCase()})` : " (a mediados del mes siguiente)"}.`;
}

/** Adelantados: lo primero que hay que mirar. El CLI del G7, el principal, arriba y destacado. */
function LeadersPanel({ r }: { r: Reading }) {
  const vote = (l: Reading["leaders"][number]) => l.vote === "bull" ? <span className="h-pill bull">a favor</span> : l.vote === "bear" ? <span className="h-pill bear">en contra</span> : l.alert ? <span className="h-pill warn">en alerta</span> : <span className="h-pill flat">no vota</span>;
  const row = (l: Reading["leaders"][number]) => <>
    <div className="h-lhead"><b>{l.label}</b>{vote(l)}</div>
    <div className="h-lval"><span className="mono big">{l.now}</span> <small className="muted mono">{l.prev}</small></div>
    <p className={`h-lstate ${l.good === true ? "up" : l.good === false ? "dn" : "al"}`}>{l.state}</p>
    <small className="muted">Anticipa: {l.anticipates} · próximo dato: {l.next.split(" · ").slice(0, 2).join(" · ")}</small>
  </>;
  const [main, ...rest] = r.leaders;
  return <div className="h-leaders" id="adelantados">
    <span className="lbl">Indicadores adelantados · se mueven antes que la economía</span>
    {main && <div className="h-lmain">{row(main)}</div>}
    <ul>{rest.map(l => <li key={l.id}>{row(l)}</li>)}</ul>
    <p className="muted" style={{ fontSize: 13, margin: 0 }}>Confirman después · <b>coincidentes</b>: {r.coincident.map(c => `${c.label} ${c.value} (${c.note})`).join(" · ")}{r.cards.p3c.map(c => ` · ${c.title.split(" · ")[0]} ${c.now}`).join("")}. Verifican al final · <b>atrasados</b>: {r.lagging.map(c => `${c.label} ${c.value} (${c.note})`).join(" · ")}.</p>
  </div>;
}

/** Laboratorio: adelantados nuevos en prueba. No votan: se vigilan junto a los 9 antes de decidir si entran. */
function LabPanel({ r }: { r: Reading }) {
  if (!r.lab.length) return null;
  const pill = (l: Reading["lab"][number]) => l.alert ? <span className="h-pill bear">en alerta</span> : l.good === false || l.good === null ? <span className="h-pill warn">vigilar</span> : <span className="h-pill bull">tranquilo</span>;
  return <div className="h-leaders h-lab" id="laboratorio">
    <span className="lbl">Laboratorio · indicadores en prueba (no votan)</span>
    <p className="muted" style={{ fontSize: 13, margin: 0 }}>Probados con datos desde los años 80 y 4 recesiones. Se vigilan unos meses junto a los adelantados; si confirman, pasan a votar. En alerta ahora: {r.lab.filter(l => l.alert).length} de {r.lab.length}. Son lentos a propósito: avisan con meses de antelación. La barra se llena hacia la alerta (vacía = lo más tranquilo de su gráfico).</p>
    <ul>{r.lab.map(l => <li key={l.id}>
      <div className="h-lhead"><b>{l.label}</b>{pill(l)}</div>
      <div className="h-lval"><span className="mono big">{l.now}</span> <small className="muted mono">{l.prev}</small></div>
      <p className={`h-lstate ${l.alert ? "dn" : l.good === true ? "up" : "al"}`}>{l.state}</p>
      {l.chart && <div className="h-labchart">
        <Sparkline series={[{ v: l.chart.v, c: l.alert ? "--bear" : l.good === true ? "--bull" : "--warn" }]} refLine={l.chart.threshold} label={l.label} />
        <small className="muted mono">Desde {l.chart.from} · {l.chart.metric} · discontinua = alerta</small>
      </div>}
      {l.dist && <div className="h-labdist">
        <div className="h-roc-track"><i style={{ width: `${l.dist.fill * 100}%`, background: l.alert ? "var(--bear)" : l.dist.fill >= 0.7 ? "var(--warn)" : "var(--flat)" }} /><b style={{ left: "100%" }} /></div>
        <small className={`mono ${l.alert ? "dn" : ""}`}>{l.dist.text}</small>
      </div>}
      <small className="muted">{l.rule}. {l.history}.</small>
    </li>)}</ul>
  </div>;
}

/** Antes del dato: qué esperar de las próximas publicaciones, con el acierto medido. */
function PreviewPanel({ r }: { r: Reading }) {
  if (!r.previews.length) return null;
  return <div className="h-previews" id="antes-del-dato">
    <span className="lbl">Antes del dato · qué esperar de lo próximo</span>
    <div className="h-prow">{r.previews.map(p => <div key={p.id} className={`h-panel h-preview ${p.lean}`}>
      <p style={{ fontSize: 14 }}><b>{p.title}</b> <small className="muted">· {p.when.split(" · ").slice(0, 2).join(" · ")}</small></p>
      <p style={{ fontSize: 14.5 }}>{p.headline}</p>
      <ul>{p.detail.map(d => <li key={d}>{d}</li>)}</ul>
      <small className="muted mono">{p.accuracy}</small>
    </div>)}</div>
  </div>;
}

/** Lo que está a punto de cambiar: los gatillos de compra del método, con su distancia de hoy. */
function WatchPanel({ r }: { r: Reading }) {
  const fresh = r.watch.filter(w => w.fresh);
  const gap = (w: Reading["watch"][number]) => w.hit ? "✓" : w.gap === null ? "—" : w.unit === "pp" ? `${fmt(Math.abs(w.gap), 2)} pp` : `${fmt(Math.abs(w.gap), 1)} %`;
  return <div className="h-watch" id="gatillos">
    {fresh.length > 0 && <div className="h-alert" role="alert"><b>⚑ Cambio importante hoy</b>{fresh.map(w => <p key={w.id}><b>{w.label}</b> · {w.role}. {w.text}</p>)}<small>Lectura del método, no una recomendación. La decisión de entrar es tuya.</small></div>}
    <span className="lbl">Lo que está a punto de cambiar · gatillos de compra del método</span>
    <ul>{r.watch.map(w => <li key={w.id} className={w.hit ? "hit" : ""}>
      <span className="h-wgap mono">{gap(w)}</span>
      <div><b>{w.label}</b> <small className="muted">· {w.role}</small><p>{w.text}</p><small className="muted mono">Hoy {w.now} · {w.target}</small></div>
    </li>)}</ul>
  </div>;
}

function LeadPanel({ r }: { r: Reading }) {
  const L = r.lead, col = (list: Reading["lead"]["bear"], tone: "bear" | "bull", title: string) => <div className="h-panel">
    <h3 style={{ fontSize: 15, color: `var(--${tone})` }}>{title} · {list.length}</h3>
    {list.length ? <ul className="h-chg">{list.map(v => <li key={v.id} className={tone}><b>{v.label}</b> <span className="muted">{v.detail}</span></li>)}</ul> : <p className="muted" style={{ fontSize: 14 }}>Ninguno.</p>}
  </div>;
  return <div style={{ display: "grid", gap: 10 }}>
    <div className="h-row" data-balance="300">{col(L.bear, "bear", "Adelantados en contra")}{col(L.bull, "bull", "Adelantados a favor")}</div>
    <p className="muted" style={{ fontSize: 13 }}>Regla: Gregory exige al menos 3 indicadores alineados. Con 3 o más hacia un lado, y más que hacia el otro, hay sesgo (con el filtro de inflación activo, solo cuentan las señales en contra); el precio decide cuándo actuar: {L.priceNote}. Las 9 señales son las de las mentorías; la inflación no vota: es el filtro del método. Validado de marzo a diciembre de 2026: de las 7 compras con señales y precio de acuerdo, 6 subían a 20 días; las 2 ventas de noviembre (13 y 18) llegaron a −10,4 % y −7,7 %, y desde el 18-nov la lectura fue «vender rebotes» (incluido el 3-dic). Muestra pequeña.</p>
  </div>;
}

/** Alerta de rotación (5 sesiones) y tabla diaria de XLP, XLY y XLY/XLP. */
function RotationCard({ r }: { r: Reading }) {
  const R = r.rotation, wd = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("es-ES", { weekday: "short", day: "numeric", timeZone: "UTC" }).replace(".", "");
  const cell = (v: number, ch: number, d: number, bad: "up" | "down") => { const c = Math.abs(ch) < 0.05 ? "var(--muted)" : (ch > 0) === (bad === "up") ? "var(--bear)" : "var(--bull)"; return <td className="c"><span className="mono">{fmt(v, d)}</span><br /><small style={{ color: c }}>{fmt(ch, 1, { sign: true, unit: " %" })}</small></td>; };
  return <article className={`h-card ${R.alert.tone}`}>
    <h3>Alerta de rotación · 5 sesiones</h3>
    <details className="h-info"><summary aria-label="Qué es la alerta de rotación">i</summary><dl className="x">{INFO_ROT}</dl></details>
    <p style={{ fontSize: 16 }}><span className={`h-pill ${R.alert.tone}`}>{R.alert.title}</span></p>
    <p className="h-today" style={{ marginTop: 0 }}>{R.alert.text}</p>
    <div className="h-scroll"><table className="h-heat h-rot"><thead><tr><th>Día</th><th>XLP<span className="h-wide"> · básico</span></th><th>XLY<span className="h-wide"> · lujo</span></th><th>XLY/XLP</th></tr></thead><tbody>
      {R.days.map(x => <tr key={x.d}><td>{wd(x.d)}</td>{cell(x.xlp, x.xlpCh, 2, "up")}{cell(x.xly, x.xlyCh, 2, "down")}{cell(x.ratio, x.ratioCh, 3, "down")}</tr>)}
      <tr className="h-rot-total"><td><b>Semana</b></td>{[R.xlp5, R.xly5, R.ratio5].map((v, i) => { const bad = i === 0 ? v > 0 : v < 0, c = Math.abs(v) < 0.05 ? "var(--muted)" : bad ? "var(--bear)" : "var(--bull)"; return <td key={i} className="c"><b style={{ color: c }}>{fmt(v, 1, { sign: true, unit: " %" })}</b></td>; })}</tr>
    </tbody></table></div>
    <p className="muted" style={{ fontSize: 12.5 }}>Rojo: malo para la bolsa (XLP que sube, XLY o XLY/XLP que caen). Verde: lo contrario.</p>
  </article>;
}

/** Lujo y financiero frente a básico (base 100, 60 sesiones) y su distancia a la regla del −10. */
function FinCard({ r }: { r: Reading }) {
  const P = r.rotation.pair, W = 560, H = 200, pad = 6, all = [...P.xly, ...P.xlf, 100];
  const lo = Math.min(...all), hi = Math.max(...all), span = Math.max(hi - lo, 1), n = Math.max(P.d.length - 1, 1);
  const x = (i: number) => pad + (W - 2 * pad - 70) * i / n, y = (v: number) => pad + (H - 2 * pad - 14) * (1 - (v - lo) / span);
  const line = (a: number[]) => a.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const lab = (i: number) => new Date(`${P.d[i]}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "");
  const bar = (name: string, v: number) => { const f = Number.isFinite(v) && v < 0 ? Math.min(-v / 10, 1) : 0, c = v <= -10 ? "var(--bear)" : v <= -7 ? "var(--warn)" : "var(--flat)";
    return <div className="h-roc"><span>{name}</span><div className="h-roc-track"><i style={{ width: `${f * 100}%`, background: c }} /><b style={{ left: "100%" }} /></div><em className="mono" style={{ color: c }}>{fmt(v, 1)}</em></div>; };
  return <article className={`h-card ${P.tone}`}>
    <h3>Lujo y financiero frente a básico (diario)</h3>
    <details className="h-info"><summary aria-label="Qué es">i</summary><dl className="x">{INFO_FIN}</dl></details>
    <p style={{ fontSize: 14.5 }}><span className={`h-pill ${P.tone}`}>{P.reading}</span></p>
    <svg className="h-spark" style={{ height: H }} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`XLY/XLP ${fmt(P.xly60, 1, { sign: true })} % y XLF/XLP ${fmt(P.xlf60, 1, { sign: true })} % en 60 sesiones`}>
      <line x1={pad} x2={W - 70} y1={y(100)} y2={y(100)} stroke="var(--line)" strokeDasharray="4 3" />
      <path d={line(P.xly)} fill="none" stroke="var(--warn)" strokeWidth={2} />
      <path d={line(P.xlf)} fill="none" stroke="#5aa9e6" strokeWidth={2} />
      <text x={W - 66} y={y(P.xly.at(-1) ?? 100) + 4} fontSize={11} fill="var(--warn)" fontFamily="var(--font-mono)">Lujo {fmt(P.xly60, 1, { sign: true })}%</text>
      <text x={W - 66} y={y(P.xlf.at(-1) ?? 100) + (Math.abs((P.xlf.at(-1) ?? 0) - (P.xly.at(-1) ?? 0)) < span * 0.08 ? 16 : 4)} fontSize={11} fill="#5aa9e6" fontFamily="var(--font-mono)">Banca {fmt(P.xlf60, 1, { sign: true })}%</text>
      {[0, Math.floor(n / 2), n].map(i => P.d[i] && <text key={i} x={x(i)} y={H - 2} textAnchor={i === 0 ? "start" : i === n ? "end" : "middle"} fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">{lab(i)}</text>)}
    </svg>
    <p className="muted" style={{ fontSize: 13 }}><b style={{ color: "var(--warn)" }}>━ XLY/XLP · lujo</b> · <b style={{ color: "#5aa9e6" }}>━ XLF/XLP · bancos</b> · base 100 hace 60 sesiones. En 5 sesiones: lujo {fmt(P.xly5, 1, { sign: true, unit: " %" })}, bancos {fmt(P.xlf5, 1, { sign: true, unit: " %" })}.</p>
    <p className="lbl" style={{ marginTop: 4 }}>Distancia a la regla del −10 (ROC 5 semanas)</p>
    {bar("Lujo", P.roc5.xly)}{bar("Bancos", P.roc5.xlf)}
    <p className="muted" style={{ fontSize: 12.5 }}>La barra se llena hacia −10. Si las dos llegan a −10 a la vez, es la confirmación de venta del método.</p>
  </article>;
}

/** Dónde entra y sale el dinero: 4 sectores que más suben y 4 que más caen en la semana (por %), con su rastro de 5 semanas; y la tabla de cierres. */
function SectorFlow({ r }: { r: Reading }) {
  const S = r.sectors, sd = (d?: string) => d ? new Date(`${d}T12:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" }).replace(".", "") : "—";
  const col = (k: Reading["sectors"][number]["kind"]) => k === "defensive" ? "var(--amber)" : k === "cyclical" ? "var(--bull)" : undefined;
  const pc = (v: number) => <span style={{ color: v >= 0 ? "var(--bull)" : "var(--bear)" }}>{fmt(v, 1, { sign: true, unit: " %" })}</span>;
  const card = (x: Reading["sectors"][number]) => <article key={x.sym} className={`h-card h-sec ${x.w1 >= 0 ? "bull" : "bear"}`}>
    <p style={{ fontSize: 14 }}><b className="mono" style={{ color: col(x.kind) }}>{x.sym}</b> <span className="muted">{x.name}</span></p>
    <div className="h-val"><b style={{ color: x.w1 >= 0 ? "var(--bull)" : "var(--bear)" }}>{fmt(x.w1, 1, { sign: true, unit: " %" })}</b><em>en la semana · {fmt(x.price, 2)}</em></div>
    <div className="h-trail" aria-label="Cambio de las últimas 5 semanas">{x.weeks.map((w, i) => <div key={w.d} className={w.ch >= 0 ? "up" : "dn"}><small>{i === x.weeks.length - 1 ? "esta" : sd(w.d)}</small><b className="mono">{fmt(w.ch, 1, { sign: true })}</b></div>)}</div>
  </article>;
  return <>
    <h3 style={{ fontSize: 16 }}>Los 4 más fuertes de la semana <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>· hacia donde va el dinero</span></h3>
    <div className="h-secrow">{S.slice(0, 4).map(card)}</div>
    <h3 style={{ fontSize: 16 }}>Los 4 más débiles de la semana <span className="muted" style={{ fontSize: 13, fontWeight: 400 }}>· de donde sale el dinero</span></h3>
    <div className="h-secrow">{[...S].reverse().slice(0, 4).map(card)}</div>
    <p className="muted" style={{ fontSize: 12.5 }}>Ordenados por el % de la semana (desde el cierre del viernes pasado). Debajo, el % de cada una de las últimas 5 semanas, de viernes a viernes: si se repite el color, el dinero lleva varias semanas en la misma dirección.</p>
    <h3 className="muted" style={{ fontSize: 15 }}>Mapa de sectores: precios de cierre</h3>
    <div className="h-panel"><div className="h-scroll"><table className="h-heat h-secmap"><thead><tr><th>Sector</th><th>Cierre de hoy</th><th>Cierre semana pasada{S[0]?.fri ? ` · ${sd(S[0].fri.d)}` : ""}</th><th>Cierre mes pasado{S[0]?.mon ? ` · ${sd(S[0].mon.d)}` : ""}</th></tr></thead><tbody>
      {S.map(x => <tr key={x.sym}><td style={{ color: col(x.kind) }}><b className="mono">{x.sym}</b> <span className="h-wide">{x.name}</span></td>
        <td className="c"><b>{fmt(x.price, 2)}</b><br /><small>{pc(x.d1)}</small></td>
        <td className="c">{fmt(x.fri?.v, 2)}<br /><small>{pc(x.w1)}</small></td>
        <td className="c">{fmt(x.mon?.v, 2)}<br /><small>{pc(x.m1)}</small></td></tr>)}
    </tbody></table></div><p className="muted" style={{ fontSize: 13 }}>En cada columna, el precio de cierre y, debajo, cuánto ha cambiado hasta hoy. Ordenado por la semana. <span style={{ color: "var(--amber)" }}>■ Defensivos</span> · <span style={{ color: "var(--bull)" }}>■ Cíclicos</span> · sin color: energía e inmobiliario.</p></div>
  </>;
}

function ChangeList({ list, empty }: { list: Change[]; empty: string }) {
  return list.length ? <ul className="h-chg">{list.map((c, i) => <li key={i} className={c.effect}><b>{c.label}</b> <span className="muted">{c.from ? `${c.from} → ${c.to}` : c.to}</span></li>)}</ul> : <p className="muted" style={{ fontSize: 14 }}>{empty}</p>;
}

/** Qué ha cambiado: lo que suma a cada tesis, lo que no se mueve y la línea de evidencia. */
function Evolution({ r }: { r: Reading }) {
  const e = r.evolution;
  if (!e) return null;
  const fam = (c: Change) => c.kind === "verdict" || c.kind === "signal";
  const bull = e.changes.filter(c => c.effect === "bull"), bear = e.changes.filter(c => c.effect === "bear");
  const d = e.daily;
  return <section id="cambios" aria-labelledby="cambios-t">
    <div className="eyebrow">Paso a paso</div>
    <h2 id="cambios-t">¿Qué ha cambiado?</h2>
    <div className="h-answer"><span className="lbl">Desde la sesión anterior ({shortDate(d.since)})</span>
      <p className="big"><span className={`h-pill ${d.sameVerdict && d.sameRegime ? "flat" : "warn"}`}>{d.sameVerdict && d.sameRegime ? "Mismo resumen, misma dirección" : "La lectura cambia"}</span></p>
      <p>{d.sameVerdict ? `Veredicto: ${r.verdict.label.toLowerCase()}, igual que ayer.` : `Veredicto: de «${d.verdictBefore}» a «${r.verdict.label}».`} {d.sameRegime ? `Régimen: ${r.regime.name}, sin cambios.` : `Régimen: de ${d.regimeBefore} a ${r.regime.name}.`}</p>
      {d.changes.length ? <ChangeList list={d.changes} empty="" /> : <p className="muted" style={{ fontSize: 14 }}>Nada ha cambiado desde la sesión anterior: ni el veredicto, ni las 9 señales, ni los termómetros.</p>}
    </div>
    <h3 style={{ fontSize: 16 }}>En la última semana (desde el {shortDate(e.since)})</h3>
    <div className="h-row" data-balance="260">
      <div className="h-panel"><h3 style={{ fontSize: 15, color: "var(--bull)" }}>Da fuerza a la tesis alcista</h3><ChangeList list={[...bull.filter(fam), ...bull.filter(c => !fam(c))]} empty="Nada nuevo a favor." /></div>
      <div className="h-panel"><h3 style={{ fontSize: 15, color: "var(--bear)" }}>Da fuerza a la tesis bajista</h3><ChangeList list={[...bear.filter(fam), ...bear.filter(c => !fam(c))]} empty="Nada nuevo en contra." /></div>
    </div>
    <p className="muted" style={{ fontSize: 14 }}><b>Señales sin cambios ({e.steady.length} de {Object.keys(r.lead.sides).length}):</b> {e.steady.length ? e.steady.join(", ") : "ninguna"}.</p>
    {e.timeline.length > 0 && <details className="h-panel h-timeline"><summary>Línea de evidencia: cambios semana a semana</summary>
      {e.timeline.map(t => <div key={t.date}><span className="when">{shortDate(t.date)}</span><ChangeList list={t.changes} empty="" /></div>)}
      <p className="muted" style={{ fontSize: 12 }}>Cada semana se reconstruye con los datos que ya se conocían ese día (con su retraso de publicación). La amplitud por empresa (Magníficas 7) solo existe para hoy.</p>
    </details>}
  </section>;
}

/** Barras de puntos del SPX por empresa: la longitud es proporcional a los puntos que resta o suma. */
function PushBars({ down, up, max }: { down: [string, number, number, number][]; up: [string, number, number, number][]; max: number }) {
  const row = ([s, pts, w, r]: [string, number, number, number], c: string) => <div key={s} className="h-bar" title={`Peso ${fmt(w, 1, { unit: " %" })} · ${fmt(r, 1, { sign: true, unit: " %" })} desde el techo`}>
    <b className="mono">{s}</b><span><i style={{ width: `${Math.max(3, Math.abs(pts) / max * 100)}%`, background: c }} /></span><em className="mono" style={{ color: c }}>{fmt(pts, 0, { sign: true })}</em></div>;
  return <div className="h-bars">
    {down.length > 0 && <><small className="muted">Restan puntos</small>{down.map(x => row(x, "var(--bear)"))}</>}
    {up.length > 0 && <><small className="muted">Suman puntos</small>{up.map(x => row(x, "var(--bull)"))}</>}
  </div>;
}

function Steps({ title, list, tone }: { title: string; list: Step[]; tone: "bull" | "bear" }) {
  const done = list.filter(s => s.ok).length;
  return <div className={`h-panel h-steps ${tone}`}>
    <h3 style={{ fontSize: 15 }}>{title} <span className={`h-pill ${done === list.length ? tone : done ? "warn" : "flat"}`}>{done} de {list.length}</span></h3>
    <ol>{list.map(s => <li key={s.id} className={s.ok ? "ok" : ""}><span className="mark" aria-label={s.ok ? "cumplido" : "pendiente"}>{s.ok ? "✓" : "○"}</span><div><b>{s.label}</b><small>{s.detail}</small></div></li>)}</ol>
  </div>;
}

function Stop({ id, n, eyebrow, title, answer, children, take, next }: { id: string; n: number; eyebrow: string; title: string; answer?: Reading["answers"][string]; children: React.ReactNode; take?: string; next?: [string, string] }) {
  return <section id={id} aria-labelledby={`${id}-t`}>
    <div className="eyebrow">{n} / 8 · {eyebrow}</div>
    <h2 id={`${id}-t`}>{title}</h2>
    {answer && <div className="h-answer"><span className="lbl">Respuesta corta</span><p className="big"><span className={`h-pill ${answer.tone}`}>{answer.pill}</span>{answer.text.startsWith("desplaz") || answer.text.startsWith("estable") ? `, ${answer.text}.` : ""}</p>{!(answer.text.startsWith("desplaz") || answer.text.startsWith("estable")) && <p>{answer.text}</p>}</div>}
    {children}
    {take && <div className="h-take"><b>Lo que te llevas</b><p>{take}</p></div>}
    {next && <a className="h-next" href={`#${next[0]}`}>Siguiente: {next[1]} ↓</a>}
  </section>;
}

export function RadarView({ r }: { r: Reading }) {
  const voters = new Set([...r.lead.bear, ...r.lead.bull, ...r.lead.neutral].map(v => v.id));
  const b = r.breadth;
  return <main id="main-content" className="main-content">
    <div className="hunter-sub">
      <span className="brand-l">Radar Cazador · EE. UU.</span>
      <nav className="hunter-dots" aria-label="Secciones del radar">{[1, 2, 3, 4, 5, 6, 7, 8].map(i => <a key={i} href={`#p${i}`}>{i}</a>)}</nav>
    </div>
    <div className="h-ticker" aria-label="Precios al último cierre">{r.ticker.map(t => <span key={t.label}>{t.label} <b>{t.value}</b>{t.change !== null && <em className={t.change >= 0 ? "up" : "dn"}> {fmt(t.change, 1, { sign: true, unit: " %" })}</em>}</span>)}</div>
    <div className="hunter" style={{ marginTop: 24 }}>
      <section id="inicio">
        <div>
          <div className="eyebrow">Radar Cazador · Estados Unidos</div>
          <h1>Salud de la economía</h1>
          <p className="muted">Mercado al cierre del {longDate(r.asOf)} · actualizado {madrid(r.fetchedAt)} (Madrid) · <span className={`h-status${r.feed === "backup" || (!r.feed && !r.live) ? " off" : r.feed === "partial" ? " part" : ""}`}>{r.feed === "partial" ? "● EN VIVO · ALGUNAS SERIES SIN ACTUALIZAR" : r.feed === "backup" || !r.live ? "● COPIA DE RESPALDO" : "● EN VIVO"}</span>{r.via?.length ? <> · fuentes: {r.via.join(", ")}</> : null}</p>
        </div>
        <div className="h-vrow">
          <div className="h-answer">
            <span className="lbl">Veredicto del radar</span>
            <p className="big"><span className={`h-pill ${r.verdict.tone}`}>{r.verdict.label}</span> {r.verdict.sub && <span className="h-pill warn">{r.verdict.sub}</span>}</p>
            <LeadMeter r={r} />
            {r.lead.against && <p className="h-today" style={{ color: `var(--${r.lead.against.startsWith("Rebote") ? "bear" : r.lead.against.startsWith("Caída") ? "bull" : "warn"})`, fontSize: 14 }}>{r.lead.against}</p>}
            <div className="h-panel h-phase"><span className="lbl">Fase del ciclo · {r.phase.n} de 4</span><p style={{ fontSize: 15 }}><b>{r.phase.name}</b></p><p className="muted" style={{ fontSize: 13.5 }}>CLI del G7 en {fmt(r.phase.level, 2)}, {r.phase.state}. Favorece: {r.phase.favors}.</p></div>
            <p className="mono" style={{ fontSize: 12 }}><Link href="/annienexus/cerebro" style={{ color: "var(--amber)" }}>Ver la tesis en el cerebro →</Link></p>
          </div>
          <div className="h-vright">
          <div className="h-row" data-balance="150">
            {[...r.families].sort((a, c) => ["red", "mixed", "green", "neutral"].indexOf(a.tone) - ["red", "mixed", "green", "neutral"].indexOf(c.tone)).map(f => <a key={f.id} href={`#${f.section}`} className={`h-fam ${f.tone}`}><i />{f.name}<small>{f.note}</small></a>)}
          </div>
          <div className="h-thermo">
            <span className="lbl">Termómetros · no votan</span>
            <div className="h-thermo-row">{r.lead.gauges.map(g => <div key={g.id} className={`h-panel h-gauge ${g.tone}`}>
              <p style={{ fontSize: 14 }}><b>{g.title}</b></p>
              <Dial pos={g.pos} ends={g.ends} label={`${g.title}: ${g.state}`} />
              <p style={{ fontSize: 14, textAlign: "center" }}><b className="mono">{g.now}</b> <span className={`h-pill ${g.tone}`}>{g.state}</span></p>
              <p className="muted" style={{ fontSize: 12.5 }}>{g.text}</p>
            </div>)}</div>
          </div>
          <div className="h-vinfo">

            {r.lead.fedNext && <div className="h-panel"><span className="lbl">Próxima Fed · {shortDate(r.lead.fedNext.date)}</span><p style={{ fontSize: 15 }}><b>{r.lead.fedNext.text.replace(/^el bono a 2 años /, "El bono a 2 años ")}</b></p><p className="muted" style={{ fontSize: 13.5 }}>El 2 años se adelanta a la Fed. Tipo actual: {fmt(r.fedRate - 0.25, 2)}–{fmt(r.fedRate, 2)} %.</p></div>}
          </div>
          </div>
        </div>
        <LeadersPanel r={r} />
        <LabPanel r={r} />
        <PreviewPanel r={r} />
        <WatchPanel r={r} />
        <div className="h-answer"><span className="lbl">Hoy en tres frases</span>{r.sentences.map((s, i) => <p key={i}>{i + 1}. {s}</p>)}</div>
        <Evolution r={r} />
        <ol className="h-route h-row" data-balance="170">
          {["Cuadrante de régimen", "¿Qué va a hacer la Fed?", "¿La economía aguanta?", "¿Hacia dónde va el dinero?", "La cuerda", "¿Qué dice el precio?", "El recuento", "Agenda del cazador"].map((t, i) => <li key={t}><a href={`#p${i + 1}`}><span>{i + 1}</span>{t}</a></li>)}
        </ol>
      </section>

      <Stop id="p1" n={1} eyebrow="Régimen macro" title="Cuadrante de régimen: ¿en qué fase del ciclo estamos?" answer={r.answers.p1} take={r.takes.p1} next={["p2", "¿qué va a hacer la Fed?"]}>
        <div className="h-regime">
        <div className="h-panel" style={{ position: "relative" }}>
          <h3 style={{ fontSize: 15 }}>Cuadrante de régimen, últimos 12 meses</h3>
          <details className="h-info"><summary aria-label="Qué es el cuadrante de régimen">i</summary><dl className="x">{REGIME_INFO}</dl></details>
          <Quadrant regime={r.regime} />
          <p className="muted" style={{ fontSize: 13 }}>En el centro, el reloj del ciclo: el punto recorre el carril en sentido contrario a las agujas del reloj (el orden del método); si va hacia atrás, retrocede. La aguja marca la fuerza de la señal: corta, régimen poco definido. ● Último punto: {monthLabel(r.regime.trail.at(-1)?.d)}. El reloj es mensual: se mueve cuando salen a la vez el CLI del G7 y el IPC de ese mes. {nextPoint(r)} ○ Meses anteriores, más tenues cuanto más antiguos.</p>
        </div>
        <div className="h-regime-side">
          <div className="h-panel"><h3 style={{ fontSize: 15 }}>Siguiente paso del ciclo: {r.regime.next.name}</h3>
            {r.regime.pending && <p style={{ fontSize: 14 }}><span className="h-pill warn">Posible cambio</span> El último dato apunta a {r.regime.pending}; se confirma si el mes que viene lo repite.</p>}
            <p style={{ fontSize: 14 }}>Qué tiene que pasar: {r.regime.next.condition}.</p>
            <p className="muted" style={{ fontSize: 13 }}>Hoy: {r.regime.next.now}.</p>
            <p className="muted" style={{ fontSize: 12 }}>Orden habitual: boom desinflacionario → boom inflacionario → estanflación → crisis deflacionaria → nuevo boom. Se cumple casi siempre, pero un choque (pandemia, guerra, energía) puede hacer que retroceda o se salte una etapa. Un cambio de cuadrante solo cuenta con 2 meses seguidos.</p></div>
          <div className="h-panel"><h3 style={{ fontSize: 15 }}>Fechas importantes · 12 meses</h3>
            {r.regime.events.length ? <ul className="h-chg">{r.regime.events.map(e => <li key={e.d + e.kind} className={e.kind}><b>{e.d}</b> <span className="muted">{e.text}</span></li>)}</ul> : <p className="muted" style={{ fontSize: 14 }}>Sin cambios de cuadrante ni giros en 12 meses.</p>}</div>
        </div>
        </div>
      </Stop>

      <Stop id="p2" n={2} eyebrow="Inflación y Fed" title="¿Qué va a hacer la Fed?" answer={r.answers.p2} take={r.takes.p2} next={["p3", "¿la economía aguanta?"]}>
        <div className="h-row" data-balance="250">{r.cards.p2.map(c => <InfoCard key={c.id} c={c} />)}</div>
      </Stop>

      <Stop id="p3" n={3} eyebrow="Crecimiento" title="¿La economía aguanta?" answer={r.answers.p3} take={r.takes.p3} next={["p4", "¿hacia dónde va el dinero?"]}>
        <h3 className="muted" style={{ fontSize: 15 }}>1 · Adelantados: avisan con meses de antelación <span style={{ fontSize: 13 }}>(● = vota en el veredicto)</span></h3>
        <div className="h-row" data-balance="250">{r.cards.p3.map(c => <InfoCard key={c.id} c={c} votes={voters.has(c.id)} />)}</div>
        <h3 className="muted" style={{ fontSize: 15 }}>2 · Coincidentes: el presente</h3>
        <div className="h-row" data-balance="250">{r.cards.p3c.map(c => <InfoCard key={c.id} c={c} />)}</div>
        <div className="h-row h-mini" data-balance="150">{r.coincident.map(m => <div key={m.label}>{m.label}<span className="mono">{m.value}</span><span className="muted">{m.note}</span></div>)}</div>
        <h3 className="muted" style={{ fontSize: 15 }}>3 · Atrasados: confirman después del giro</h3>
        <div className="h-row h-mini" data-balance="150">{r.lagging.map(m => <div key={m.label}>{m.label}<span className="mono">{m.value}</span><span className="muted">{m.note}</span></div>)}</div>
      </Stop>

      <Stop id="p4" n={4} eyebrow="Sectores" title="¿Hacia dónde va el dinero?" answer={r.answers.p4} take={r.takes.p4} next={["p5", "la cuerda"]}>
        <div className="h-row" data-balance="250">{r.cards.p4.filter(c => ["xlyxlp", "xly", "xlp"].includes(c.id)).map(c => <InfoCard key={c.id} c={c} />)}</div>
        <div className="h-row" data-balance="250">
          <RotationCard r={r} />
          <FinCard r={r} />
        </div>
        <SectorFlow r={r} />
      </Stop>

      <Stop id="p5" n={5} eyebrow="La cuerda" title="La cuerda: ¿cuántos tiran del mercado?" answer={r.answers.p5} take={r.takes.p5} next={["p6", "¿qué dice el precio?"]}>
        <div className="h-cuerda">
          <div>
          {b.weighted ? <article className={`h-card ${b.weighted.since.move < 0 ? "bear" : "bull"}`}>
            <h3>Quién empuja el SPX (ponderado)</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{dl([["Qué mide", "Cuántos puntos del SPX aporta cada empresa: su peso en el índice (precio × acciones) por lo que ha subido o bajado. Una empresa grande que cae poco puede restar más que una pequeña que se hunde."], ["Cómo leerlo", "Si la caída la explican tres o cuatro empresas, es un problema de los grandes, no del mercado. Si los puntos negativos se reparten entre muchas, la cuerda se rompe."]])}</dl></details>
            <div className="h-val"><b>{fmt(b.weighted.since.move, 0, { sign: true })}</b><em>puntos desde el techo del {shortDate(b.weighted.since.from)}</em></div>
            {b.weighted.since.move < 0 && <p className="h-today" style={{ marginTop: 0 }}>Las tres primeras explican el <b>{fmt(b.weighted.since.down.slice(0, 3).reduce((a, x) => a + x[1], 0) / b.weighted.since.move * 100, 0)} %</b> de la caída.</p>}
            <PushBars down={b.weighted.since.down} up={b.weighted.since.up} max={Math.max(1, ...[...b.weighted.since.down, ...b.weighted.since.up].map(x => Math.abs(x[1])))} />
            <p className="h-today">Último mes: {fmt(b.weighted.month.move, 0, { sign: true })} puntos · restan {b.weighted.month.down.slice(0, 3).map(x => `${x[0]} ${fmt(x[1], 0, { sign: true })}`).join(", ") || "—"} · suman {b.weighted.month.up.slice(0, 3).map(x => `${x[0]} ${fmt(x[1], 0, { sign: true })}`).join(", ") || "—"}.</p>
          </article> : null}
          <article className={`h-card ${(b.newhl.l.at(-1) ?? 0) > 100 ? "bear" : "bull"}`}>
            <h3>Mínimos y máximos de 1 año, por semana</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{INFO_HL}</dl></details>
            <Bars height={230} width={560} refs={[{ value: -100, text: "100 mínimos: el daño se contagia", color: "--bear" }]} label="Barras semanales de nuevos máximos y mínimos" items={b.newhl.h.map((h, i) => ({ values: [h, -b.newhl.l[i]], colors: ["--bull", "--bear"], label: i % 4 === 0 ? b.newhl.d[i].slice(5) : "" }))} />
            <p className="h-today">{(b.newhl.d.at(-1) ?? "") > b.asOf ? "Semana en curso" : "Última semana"}: <b className="mono">{b.newhl.h.at(-1)}</b> máximos y <b className="mono">{b.newhl.l.at(-1)}</b> mínimos.{b.cum ? ` Línea acumulada ${b.cum.above ? "por encima" : "por debajo"} de su media desde el ${shortDate(b.cum.since)}.` : ""} Si los mínimos pasan de 100, el daño se contagia.</p>
          </article>
          {b.weighted && <article className={`h-card ${b.weighted.belowW > 50 ? "bear" : b.weighted.belowW > b.weighted.belowN + 5 ? "warn" : "flat"}`}>
            <h3>Por debajo de su media de 50 (ponderado)</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{dl([["Qué mide", "Qué parte del SPX está por debajo de su media de 50 sesiones: contando empresas y pesando por tamaño."], ["Cómo leerlo", "Si el peso bajo la media es mucho mayor que el número de empresas, los que fallan son los grandes. Si las dos cifras pasan del 50 %, la debilidad es general."]])}</dl></details>
            <div className="h-val"><b>{fmt(b.weighted.belowW, 1, { unit: " %" })}</b><em>del peso del índice · {fmt(b.weighted.belowN, 1, { unit: " %" })} de las empresas</em></div>
            <p className="h-today">Las más grandes por debajo (distancia a su media): {b.weighted.belowTop.map(([s, , d]) => `${s} ${fmt(d, 1, { unit: " %" })}`).join(", ")}.</p>
          </article>}
          </div>
          <div>
          {b.weighted && <article className={`h-card ${b.weighted.top.filter(x => x[3]).length >= 5 ? "warn" : "flat"}`}>
            <h3>Las 10 que más pesan en el SPX</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{dl([["Qué mide", "Las diez empresas más grandes del índice, una por una: su peso, cuánto caen desde su máximo de 1 año, si están bajo su media de 50 sesiones y cuánto les queda para su mínimo de 1 año."], ["Cómo leerlo", "Si una de ellas rompe su mínimo de 1 año, por su peso arrastra el índice aunque el resto suba: es la señal de que la cuerda se puede romper por arriba."]])}</dl></details>
            <div className="h-scroll"><table className="h-heat h-top"><thead><tr><th>Empresa</th><th>Peso</th><th title="Desde su máximo de 1 año">vs máx.</th><th title="Frente a su media de 50 sesiones">M50</th></tr></thead><tbody>
              {b.weighted.top.map(([s, w, fh, below, fl]) => <tr key={s}><td><b className="mono">{s}</b>{fl < 3 && <span className="h-pill bear" style={{ marginLeft: 6, fontSize: 10 }}>{fl < 0.5 ? "en mínimo" : "cerca mín."}</span>}</td><td className="c">{fmt(w, 1, { unit: " %" })}</td><td className="c" style={{ color: fh < -15 ? "var(--bear)" : fh < -5 ? "var(--warn)" : "var(--bull)" }}>{fmt(fh, 1, { unit: " %" })}</td><td className="c" style={{ color: below ? "var(--bear)" : "var(--bull)" }}>{below ? "bajo" : "sobre"}</td></tr>)}
            </tbody></table></div>
            <p className="h-today">«vs máx.»: cuánto caen desde su máximo de 1 año. «M50»: si cotizan bajo o sobre su media de 50 sesiones. {b.weighted.top.filter(x => x[3]).length} de las 10 están bajo su media{b.weighted.top.some(x => x[4] < 3) ? `; cerca de su mínimo: ${b.weighted.top.filter(x => x[4] < 3).map(x => x[0]).join(", ")}` : "; ninguna cerca de su mínimo de 1 año"}.</p>
          </article>}
          {b.breaks && <article className={`h-card ${b.breaks.lows.length > b.breaks.highs.length ? "bear" : "bull"}`}>
            <h3>Quién rompe máximos y mínimos de 1 año</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{dl([["Qué mide", "Las empresas del SPX que tocaron su precio más alto o más bajo de las últimas 52 semanas en las últimas 5 sesiones. Entre paréntesis, cuánto se han movido en esas 5 sesiones."], ["Cómo leerlo", "Si los máximos son de pocos sectores y los mínimos se extienden, la cuerda se rompe por dentro. «Dow» marca las que también están en el Dow Jones."]])}</dl></details>
            <div className="h-val"><b>{b.breaks.highs.length} · {b.breaks.lows.length}</b><em>en máximos · en mínimos (últimas 5 sesiones)</em></div>
            {b.weighted && <p className="h-today">Las de máximos pesan <b className="mono" style={{ color: "var(--bull)" }}>{fmt(b.weighted.highsW, 1, { unit: " %" })}</b> del SPX; las de mínimos, <b className="mono" style={{ color: "var(--bear)" }}>{fmt(b.weighted.lowsW, 1, { unit: " %" })}</b>.</p>}
            {([["Máximos", b.breaks.highs, "var(--bull)"], ["Mínimos", b.breaks.lows, "var(--bear)"]] as [string, [string, number, boolean, number?][], string][]).map(([t, list, c]) => list.length ? <div key={t} className="h-scroll"><table className="h-heat h-top"><thead><tr><th style={{ color: c }}>{t}</th><th>Peso</th><th title="Variación en las últimas 5 sesiones">5 d</th></tr></thead><tbody>
              {list.slice(0, 8).map(([sym, ch, , w]) => <tr key={sym}><td><b className="mono">{sym}</b></td><td className="c">{w !== undefined ? fmt(w, 2, { unit: " %" }) : "—"}</td><td className="c" style={{ color: ch >= 0 ? "var(--bull)" : "var(--bear)" }}>{fmt(ch, 1, { sign: true, unit: " %" })}</td></tr>)}
              {list.length > 8 && <tr><td colSpan={3} className="muted" style={{ fontSize: 12 }}>y {list.length - 8} más, más pequeñas</td></tr>}
            </tbody></table></div> : <p key={t} className="h-today"><b style={{ color: c }}>{t}:</b> ninguna.</p>)}
            <p className="h-today muted" style={{ fontSize: 13 }}>Qué mirar: si en mínimos aparece una empresa grande (más del 2 % de peso), es alarma. Ordenadas por peso.</p>
          </article>}
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Amplitud calculada sobre los componentes del SPX al {longDate(b.asOf)}.</p>
      </Stop>

      <Stop id="p6" n={6} eyebrow="Precio y miedo" title="¿Qué dice el precio?" answer={r.answers.p6} take={r.takes.p6} next={["p7", "el recuento"]}>
        <div className="h-row" data-balance="250">{r.cards.p6.map(c => <InfoCard key={c.id} c={c} />)}</div>
      </Stop>

      <Stop id="p7" n={7} eyebrow="El recuento" title="El recuento: ¿hay tendencia para cazar?" take={r.takes.p7} next={["p8", "qué viene"]}>
        <div className="h-answer"><span className="lbl">Veredicto</span><p className="big"><span className={`h-pill ${r.verdict.tone}`}>{r.verdict.label}</span> {r.verdict.sub && <span className="h-pill warn">{r.verdict.sub}</span>}</p>
          <p>Primero mandan los adelantados (3 o más hacia un lado y más que hacia el otro), el precio decide cuándo actuar y la fase del ciclo da la convicción; la confirmación completa llega con las fórmulas del método. Hoy: {r.lead.bear.length} adelantados en contra, {r.lead.bull.length} a favor; fase {r.phase.n} de 4, {r.phase.name.toLowerCase()}.</p></div>
        <div className="h-row h-tally" data-balance="140">
          <div><b style={{ color: "var(--bear)" }}>{r.lead.bear.length}</b><span className="muted">adelantados en contra</span></div>
          <div><b style={{ color: "var(--flat)" }}>{r.lead.neutral.length}</b><span className="muted">sin voto</span></div>
          <div><b style={{ color: "var(--bull)" }}>{r.lead.bull.length}</b><span className="muted">adelantados a favor</span></div>
          <div><b style={{ color: `var(--${r.lead.price === "bear" ? "bear" : r.lead.price === "bull" ? "bull" : "flat"})` }}>{r.lead.price === "bear" ? "Bajista" : r.lead.price === "bull" ? "Alcista" : "Neutro"}</b><span className="muted">precio: {r.lead.priceNote}</span></div>
        </div>
        <h3 style={{ fontSize: 15, marginTop: 4 }}>Las 7 familias (contexto: {r.verdict.red} en contra, {r.verdict.mixed} en alerta, {r.verdict.green} a favor, {r.verdict.neutral} neutral)</h3>
        <div className="h-famlist">{r.families.map(f => <div key={f.id}><span style={{ fontWeight: 500 }}>{f.name}</span><span className={`h-pill ${FAM_TONE[f.tone]}`}>{FAM_LABEL[f.tone]} · {f.note}</span></div>)}</div>
        <h3 style={{ fontSize: 17, marginTop: 8 }}>Las fórmulas del método</h3>
        <div className="h-row" data-balance="300">
          <div style={{ display: "grid", gap: 10 }}>
            <Steps title="Compra de medio plazo · 4 pasos" list={r.formulas.buy} tone="bull" />
            <div className={`h-panel h-steps ${r.formulas.buyFilter.ok ? "alert" : ""}`}><p style={{ fontSize: 14 }}><span className={`h-pill ${r.formulas.buyFilter.ok ? "bear" : "bull"}`}>{r.formulas.buyFilter.ok ? "Filtro activo" : "Filtro superado"}</span> {r.formulas.buyFilter.label}. <span className="muted">{r.formulas.buyFilter.detail}.</span></p>
              <p className="muted" style={{ fontSize: 13 }}>Refuerzos: {r.formulas.buyBoost.map(s => `${s.ok ? "✓" : "○"} ${s.label} (${s.detail})`).join(" · ")}.</p></div>
          </div>
          <div style={{ display: "grid", gap: 10 }}>
            <Steps title="Tesis bajista · 3 señales" list={r.formulas.sell} tone="bear" />
            <div className={`h-panel h-steps ${r.formulas.confirm.ok ? "alert" : ""}`}><p style={{ fontSize: 14 }}><span className={`h-pill ${r.formulas.confirm.ok ? "bear" : "flat"}`}>{r.formulas.confirm.ok ? "Confirmada" : "Sin confirmar"}</span> {r.formulas.confirm.label}.</p><p className="muted" style={{ fontSize: 13 }}>{r.formulas.confirm.detail}</p></div>
          </div>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Ninguna fórmula es una orden automática: dicen hacia dónde hay tesis y cuánta confirmación tiene. Cómo entrar: anticipada (gira la macro, tamaño pequeño) y confirmada (acompañan la rotación y el precio). Cada tesis lleva escrito el dato que la invalida.</p>
        <h3 style={{ fontSize: 17, marginTop: 8 }}>Fase del ciclo</h3>
        <div className="h-row" data-balance="200">{([[1, "Expansión temprana", "bajo 100 y subiendo", "cíclicos, small caps, emergentes"], [2, "Expansión madura", "sobre 100 y subiendo", "acciones y materias primas"], [3, "Contracción temprana", "sobre 100 y gira a la baja", "defensivos, bonos de calidad, oro; vender rebotes"], [4, "Contracción profunda", "bajo 100 y cayendo", "efectivo, Tesoro, oro; liquidez para el suelo"]] as const).map(([n, name, cli, fav]) =>
          <div key={n} className={`h-panel ${r.phase.n === n ? "alert" : ""}`} style={r.phase.n === n ? { borderColor: "var(--amber)" } : { opacity: 0.6 }}><p style={{ fontSize: 14 }}><b>{n}. {name}</b>{r.phase.n === n && <span className="h-pill warn" style={{ marginLeft: 6 }}>Hoy</span>}</p><p className="muted" style={{ fontSize: 13 }}>CLI {cli} · {fav}</p></div>)}</div>
        <p className="muted" style={{ fontSize: 13 }}>Tip de Gregory: la bolsa suele hacer techo entre 3 y 12 meses después del techo del CLI. Por eso la fase 3 es la zona de venta; en la fase 4 ya es tarde y toca liquidez para el siguiente suelo. El cuadrante mira la dirección del CLI y la inflación; la fase añade el nivel frente a 100.</p>
        <h3 style={{ fontSize: 17, marginTop: 8 }}>Los adelantados, uno a uno</h3>
        <LeadPanel r={r} />
        <div className="h-panel"><h3 style={{ fontSize: 15 }}>Qué cambiaría la lectura</h3>
          <p><span className="h-pill bear">Hacia bajista confirmada</span></p>
          <ul className="h-plain">
            <li><b>Regla del −10:</b> los dos ratios cíclicos pierden a la vez un 10 % frente a consumo básico en 5 semanas: financiero (XLF/XLP) y lujo (XLY/XLP). Hoy: {r.cards.p4.find(c => c.id === "roc5")?.now} · {r.cards.p4.find(c => c.id === "roc5")?.prev.split(" · ")[0]}.</li>
            <li><b>Curva de bonos:</b> el 10 años menos el 2 años llega a 0 (alerta estructural).</li>
            <li><b>CLI del G7:</b> un segundo mes sin crecer y cayendo (vota en contra).</li>
            <li><b>Subsidios por desempleo:</b> la media de 4 semanas sube 3 semanas seguidas.</li>
            <li><b>La cuerda se rompe:</b> más de 100 empresas del SPX marcan mínimo de 1 año en una semana.</li>
          </ul>
          <p><span className="h-pill bull">Hacia alcista</span></p>
          <ul className="h-plain">
            <li><b>CLI del G7</b> vuelve a subir (vota a favor).</li>
            <li><b>Inflación:</b> el IPC cruza por debajo de su media de 10 meses.</li>
            <li><b>Bono a 2 años</b> gira a la baja (el mercado deja de esperar subidas de tipos).</li>
            <li><b>Impulso de amplitud:</b> el % de acciones sobre su media de 50 pasa de cerca de 20 a 90.</li>
            <li><b>Lujo frente a consumo básico (XLY/XLP)</b> vuelve a cotizar por encima de sus dos medias, EMA 50 y EMA 200.</li>
          </ul></div>
      </Stop>

      <Stop id="p8" n={8} eyebrow="Agenda del cazador" title="Agenda del cazador: qué viene y qué haremos">
        <p className="muted">Regla AWNexus: decidir hoy qué haremos con cada resultado. Decidir con la noticia encima es decidir con miedo o con euforia.</p>
        <div style={{ display: "grid", gap: 10 }}>{r.agenda.map(a => <div key={a.title} className="h-ev"><span className="when">{a.when}</span><h3 style={{ fontSize: 16 }}>{a.title}</h3><ul>{a.ifs.map(t => <li key={t}>{t}</li>)}</ul></div>)}</div>
      </Stop>

      <p className="h-foot">Datos: FRED (Reserva Federal de St. Louis), OCDE, Yahoo Finance y cálculo propio sobre los componentes del SPX. Material educativo; no es asesoramiento financiero.</p>
    </div>
    <Balance />
  </main>;
}

const dl = (rows: [string, string][]) => rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>);
const REGIME_INFO = dl(INFO.regime);
const INFO_HL = dl(INFO.newhl);
