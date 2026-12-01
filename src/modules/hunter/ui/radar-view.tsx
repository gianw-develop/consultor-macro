import Link from "next/link";
import type { Card, Reading } from "../compute";
import { fmt } from "../math";
import { Bars, Quadrant, Sparkline } from "./charts";
import { Balance } from "./balance";
import { INFO } from "../content";
import "./hunter.css";

const TONE_LABEL = { bull: "Bueno para la bolsa", bear: "Malo para la bolsa", warn: "Alerta", flat: "Neutral" } as const;
const FAM_TONE = { red: "bear", mixed: "warn", green: "bull", neutral: "flat" } as const;
const FAM_LABEL = { red: "En contra", mixed: "Alerta", green: "A favor", neutral: "Neutral" } as const;

const madrid = (iso: string) => new Date(iso).toLocaleString("es-ES", { timeZone: "Europe/Madrid", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const longDate = (d: string) => new Date(d + "T12:00:00Z").toLocaleDateString("es-ES", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

function InfoCard({ c }: { c: Card }) {
  return <article className={`h-card ${c.tone}`}>
    <h3>{c.title}</h3>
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
            <div className="h-meter" aria-label={`${r.verdict.red} familias en contra, ${r.verdict.mixed} en alerta, ${r.verdict.green} a favor, ${r.verdict.neutral} neutrales`}>
              {(["red", "mixed", "green", "neutral"] as const).flatMap(t => r.families.filter(f => f.tone === t).map(f => <span key={f.id} className={t} title={f.name} />))}
            </div>
            <p className="mono" style={{ fontSize: 12, color: "var(--muted)" }}>{r.verdict.red} de 7 en contra · umbral de anticipación: 5 con el CLI del G7</p>
            <p className="mono" style={{ fontSize: 12 }}><Link href="/annienexus/cerebro" style={{ color: "var(--amber)" }}>Ver la tesis en el cerebro →</Link></p>
          </div>
          <div className="h-row" data-balance="150">
            {[...r.families].sort((a, c) => ["red", "mixed", "green", "neutral"].indexOf(a.tone) - ["red", "mixed", "green", "neutral"].indexOf(c.tone)).map(f => <a key={f.id} href={`#${f.section}`} className={`h-fam ${f.tone}`}><i />{f.name}<small>{f.note}</small></a>)}
          </div>
        </div>
        <div className="h-answer"><span className="lbl">Hoy en tres frases</span>{r.sentences.map((s, i) => <p key={i}>{i + 1}. {s}</p>)}</div>
        <ol className="h-route h-row" data-balance="170">
          {["Cuadrante de régimen", "¿Qué va a hacer la Fed?", "¿La economía aguanta?", "¿Hacia dónde va el dinero?", "La cuerda", "¿Qué dice el precio?", "El recuento", "Agenda del cazador"].map((t, i) => <li key={t}><a href={`#p${i + 1}`}><span>{i + 1}</span>{t}</a></li>)}
        </ol>
      </section>

      <Stop id="p1" n={1} eyebrow="Régimen macro" title="Cuadrante de régimen: ¿en qué fase del ciclo estamos?" answer={r.answers.p1} take={r.takes.p1} next={["p2", "¿qué va a hacer la Fed?"]}>
        <div className="h-panel" style={{ position: "relative" }}>
          <h3 style={{ fontSize: 15 }}>Cuadrante de régimen, últimos 12 meses</h3>
          <details className="h-info"><summary aria-label="Qué es el cuadrante de régimen">i</summary><dl className="x">{REGIME_INFO}</dl></details>
          <Quadrant regime={r.regime} />
          <p className="muted" style={{ fontSize: 13 }}>● hoy ({r.regime.trail.at(-1)?.d}) · ○ meses anteriores</p>
        </div>
      </Stop>

      <Stop id="p2" n={2} eyebrow="Inflación y Fed" title="¿Qué va a hacer la Fed?" answer={r.answers.p2} take={r.takes.p2} next={["p3", "¿la economía aguanta?"]}>
        <div className="h-row" data-balance="250">{r.cards.p2.map(c => <InfoCard key={c.id} c={c} />)}</div>
      </Stop>

      <Stop id="p3" n={3} eyebrow="Crecimiento" title="¿La economía aguanta?" answer={r.answers.p3} take={r.takes.p3} next={["p4", "¿hacia dónde va el dinero?"]}>
        <h3 className="muted" style={{ fontSize: 15 }}>Adelantados: avisan con meses de antelación</h3>
        <div className="h-row" data-balance="250">{r.cards.p3.map(c => <InfoCard key={c.id} c={c} />)}</div>
        <h3 className="muted" style={{ fontSize: 15 }}>Coincidentes: confirman lo que ya está pasando</h3>
        <div className="h-row h-mini" data-balance="150">{r.coincident.map(m => <div key={m.label}>{m.label}<span className="mono">{m.value}</span><span className="muted">{m.note}</span></div>)}</div>
      </Stop>

      <Stop id="p4" n={4} eyebrow="Sectores" title="¿Hacia dónde va el dinero?" answer={r.answers.p4} take={r.takes.p4} next={["p5", "la cuerda"]}>
        <div className="h-row" data-balance="250">{r.cards.p4.map(c => <InfoCard key={c.id} c={c} />)}</div>
        <h3 className="muted" style={{ fontSize: 15 }}>Mapa de sectores: dónde está el dinero</h3>
        <div className="h-panel"><div className="h-scroll"><table className="h-heat"><thead><tr><th>Sector</th><th>1 mes</th><th>3 meses</th><th>Desde el techo del S&amp;P</th></tr></thead><tbody>
          {r.sectors.map(s => <tr key={s.sym}><td><b className="mono">{s.sym}</b> {s.name}</td>{[s.m1, s.m3, s.peak].map((v, i) => { const a = Math.min(Math.abs(v) / 15, 1), c = v >= 0 ? "var(--bull)" : "var(--bear)"; return <td key={i} className="c" style={{ color: c, background: `color-mix(in srgb, ${c} ${Math.round(a * 28)}%, transparent)` }}>{fmt(v, 1, { sign: true, unit: " %" })}</td>; })}</tr>)}
        </tbody></table></div><p className="muted" style={{ fontSize: 13 }}>Ordenado por 3 meses. Arriba, lo que más sube; abajo, lo que más cae.</p></div>
        <h3 className="muted" style={{ fontSize: 15 }}>Apetito por riesgo y refugios</h3>
        <div className="h-row" data-balance="250">{r.cards.p4b.map(c => <InfoCard key={c.id} c={c} />)}</div>
      </Stop>

      <Stop id="p5" n={5} eyebrow="La cuerda" title="La cuerda: ¿cuántos tiran del mercado?" answer={r.answers.p5} take={r.takes.p5} next={["p6", "¿qué dice el precio?"]}>
        <div className="h-row" data-balance="250">
          <article className={`h-card ${b.m7 < 0 && b.rest > 0 ? "warn" : b.m7 > 0 && b.rest < 0 ? "bear" : "flat"}`}>
            <h3>Magníficas 7 frente a las otras 493</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{INFO_M7}</dl></details>
            <Bars label={`Magníficas 7 ${fmt(b.m7, 1)} %, otras 493 ${fmt(b.rest, 1)} %, S&P ${fmt(b.spx, 1)} %, equiponderado ${fmt(b.ew, 1)} %`} items={[{ label: `M7 ${fmt(b.m7, 1)}`, values: [b.m7], colors: [b.m7 < 0 ? "--bear" : "--bull"] }, { label: `493 ${fmt(b.rest, 1)}`, values: [b.rest], colors: [b.rest < 0 ? "--bear" : "--bull"] }, { label: `S&P ${fmt(b.spx, 1)}`, values: [b.spx], colors: [b.spx < 0 ? "--bear" : "--bull"] }, { label: `Equip. ${fmt(b.ew, 1)}`, values: [b.ew], colors: [b.ew < 0 ? "--bear" : "--bull"] }]} />
            <p className="h-today">{b.m7detail.slice().sort((x, y) => x[1] - y[1]).slice(0, 3).map(([s, v]) => `${s} ${fmt(v, 0, { sign: true, unit: " %" })}`).join(", ")}. Desde el techo del {longDate(b.peak)}.</p>
          </article>
          <article className={`h-card ${(b.newhl.l.at(-1) ?? 0) > 100 ? "bear" : "bull"}`}>
            <h3>Mínimos y máximos de 1 año, por semana</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{INFO_HL}</dl></details>
            <Bars label="Barras semanales de nuevos máximos y mínimos" items={b.newhl.h.map((h, i) => ({ values: [h, -b.newhl.l[i]], colors: ["--bull", "--bear"], label: i % 4 === 0 ? b.newhl.d[i].slice(5) : "" }))} />
            <p className="h-today">Última semana: <b className="mono">{b.newhl.h.at(-1)}</b> máximos y <b className="mono">{b.newhl.l.at(-1)}</b> mínimos. Si los mínimos pasan de 100, el daño se contagia.</p>
          </article>
          <article className={`h-card ${b.dow.points < 0 ? "bear" : "bull"}`}>
            <h3>Dow 30: quién explica el movimiento</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{INFO_DOW}</dl></details>
            <div className="h-val"><b>{fmt(b.dow.points, 0, { sign: true })}</b><em>puntos desde el {longDate(b.dow.peak)}</em></div>
            <p className="h-today">{b.dow.top.slice(0, 2).map(([s, v]) => `${s} ${fmt(v, 0, { sign: true })}`).join(" · ")}: {fmt(Math.abs((b.dow.top[0][1] + b.dow.top[1][1]) / b.dow.points * 100), 0)} % del movimiento. La mediana de los 30 valores: {fmt(b.dow.median, 1, { sign: true, unit: " %" })}.</p>
          </article>
          <article className={`h-card ${Math.abs(b.qqq - b.qqew) < 2 && b.qqq < 0 ? "bear" : "flat"}`}>
            <h3>Nasdaq 100: normal frente a equiponderado</h3>
            <details className="h-info"><summary aria-label="Qué mide">i</summary><dl className="x">{INFO_QQ}</dl></details>
            <div className="h-val"><b>{fmt(b.qqq, 1, { sign: true, unit: " %" })}</b><em>equiponderado {fmt(b.qqew, 1, { sign: true, unit: " %" })}</em></div>
            <p className="h-today">{Math.abs(b.qqq - b.qqew) < 2 ? "Caen casi igual: el daño es general, no solo de los gigantes." : b.qqq < b.qqew ? "Caen más los gigantes que el resto." : "Aguantan más los gigantes que el resto."}</p>
          </article>
        </div>
        <p className="muted" style={{ fontSize: 13 }}>Amplitud calculada sobre los componentes del S&amp;P 500 y del Dow al {longDate(b.asOf)}.</p>
      </Stop>

      <Stop id="p6" n={6} eyebrow="Precio y miedo" title="¿Qué dice el precio?" answer={r.answers.p6} take={r.takes.p6} next={["p7", "el recuento"]}>
        <div className="h-row" data-balance="250">{r.cards.p6.map(c => <InfoCard key={c.id} c={c} />)}</div>
      </Stop>

      <Stop id="p7" n={7} eyebrow="El recuento" title="El recuento: ¿hay tendencia para cazar?" take={r.takes.p7} next={["p8", "qué viene"]}>
        <div className="h-answer"><span className="lbl">Veredicto</span><p className="big"><span className={`h-pill ${r.verdict.tone}`}>{r.verdict.label}</span> {r.verdict.sub && <span className="h-pill warn">{r.verdict.sub}</span>}</p>
          <p>No hay combinación fija: contamos cuántas familias empujan a cada lado. Hoy {r.verdict.red} de 7 están en contra.</p></div>
        <div className="h-row h-tally" data-balance="140">
          <div><b style={{ color: "var(--bear)" }}>{r.verdict.red}</b><span className="muted">en contra</span></div>
          <div><b style={{ color: "var(--warn)" }}>{r.verdict.mixed}</b><span className="muted">en alerta</span></div>
          <div><b style={{ color: "var(--bull)" }}>{r.verdict.green}</b><span className="muted">a favor</span></div>
          <div><b style={{ color: "var(--flat)" }}>{r.verdict.neutral}</b><span className="muted">neutral</span></div>
        </div>
        <div className="h-famlist">{r.families.map(f => <div key={f.id}><span style={{ fontWeight: 500 }}>{f.name}</span><span className={`h-pill ${FAM_TONE[f.tone]}`}>{FAM_LABEL[f.tone]} · {f.note}</span></div>)}</div>
        <div className="h-panel"><h3 style={{ fontSize: 15 }}>Umbral de anticipación AWNexus</h3>
          <p><b className="mono">{r.verdict.red} de 7</b> familias en contra. Con 5 de 7 y el CLI del G7 entre ellas (el indicador de más peso), hay base para anticiparse a una tendencia bajista. Regla del CLI: un primer mes sin crecer es la alerta; un segundo mes cayendo, la confirmación.</p></div>
        <div className="h-panel"><h3 style={{ fontSize: 15 }}>Qué cambiaría la lectura</h3>
          <p><span className="h-pill bear">Hacia bajista confirmada</span> XLF/XLP toca −10 · la curva 10Y−2Y toca 0 · el CLI del G7 gira a la baja · los subsidios suben 3 semanas seguidas · los mínimos de 1 año pasan de 100.</p>
          <p><span className="h-pill bull">Hacia alcista</span> el PCE vuelve bajo su media · el 2 años gira a la baja · el % de acciones sobre su media de 50 pasa de 20 a 90 · XLY/XLP recupera sus dos EMA.</p></div>
      </Stop>

      <Stop id="p8" n={8} eyebrow="Agenda del cazador" title="Agenda del cazador: qué viene y qué haremos">
        <p className="muted">Regla AWNexus: decidir hoy qué haremos con cada resultado. Decidir con la noticia encima es decidir con miedo o con euforia.</p>
        <div style={{ display: "grid", gap: 10 }}>{r.agenda.map(a => <div key={a.title} className="h-ev"><span className="when">{a.when}</span><h3 style={{ fontSize: 16 }}>{a.title}</h3><ul>{a.ifs.map(t => <li key={t}>{t}</li>)}</ul></div>)}</div>
      </Stop>

      <p className="h-foot">Datos: FRED (Reserva Federal de St. Louis), OCDE, Yahoo Finance y cálculo propio sobre los componentes del S&amp;P 500 y del Dow. Material educativo; no es asesoramiento financiero.</p>
    </div>
    <Balance />
  </main>;
}

const dl = (rows: [string, string][]) => rows.map(([a, b]) => <div key={a}><dt>{a}</dt><dd>{b}</dd></div>);
const REGIME_INFO = dl(INFO.regime);
const INFO_M7 = dl(INFO.m7);
const INFO_HL = dl(INFO.newhl);
const INFO_DOW = dl(INFO.dow);
const INFO_QQ = dl(INFO.qq);
