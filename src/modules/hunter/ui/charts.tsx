/** Gráficos SVG del Radar (se pintan en el servidor, sin JavaScript). */
import type { Reading, Spark } from "../compute";

const col = (c: string) => `var(${c === "--muted" ? "--muted" : c})`;

export function Sparkline({ series, refLine, label }: { series: Spark[]; refLine?: number; label: string }) {
  const W = 300, H = 46, P = 4;
  const all = series.flatMap(s => s.v).concat(refLine !== undefined ? [refLine] : []);
  if (!all.length) return null;
  let lo = Math.min(...all), hi = Math.max(...all); if (hi === lo) { hi += 1; lo -= 1; }
  const n = Math.max(...series.map(s => s.v.length));
  const X = (i: number) => P + (W - 2 * P) * i / Math.max(1, n - 1), Y = (v: number) => H - P - (H - 2 * P) * (v - lo) / (hi - lo);
  return <svg className="h-spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Evolución reciente de ${label}`}>
    {refLine !== undefined && <line x1={P} x2={W - P} y1={Y(refLine)} y2={Y(refLine)} stroke="var(--line)" strokeDasharray="3 3" />}
    {series.map((s, k) => {
      const off = n - s.v.length, pts = s.v.map((v, i) => `${X(i + off).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
      const lv = s.v[s.v.length - 1];
      return <g key={k}>
        <polyline fill="none" points={pts} style={{ stroke: col(s.c) }} strokeWidth={k ? 1.2 : 2} strokeDasharray={k ? "4 3" : undefined} strokeLinejoin="round" />
        {!k && lv !== undefined && <circle cx={X(n - 1)} cy={Y(lv)} r={3.2} style={{ fill: col(s.c) }} />}
      </g>;
    })}
  </svg>;
}

/**
 * Cuadrante de régimen con el reloj del ciclo en el centro: el carril recorre los cuatro cuadrantes en el orden
 * de la M08 (sentido contrario a las agujas del reloj); el punto se sitúa por el ángulo de sus dos coordenadas
 * y la aguja marca la fuerza de la señal (corta = régimen poco definido).
 */
export function Quadrant({ regime, compact = false }: { regime: Reading["regime"]; compact?: boolean }) {
  const W = compact ? 300 : 560, H = compact ? 220 : 440, cx = W / 2, cy = H / 2;
  const t = regime.trail.length ? regime.trail : [{ d: "", x: regime.x, y: regime.y }];
  const sx = Math.max(0.02, ...t.map(p => Math.abs(p.x))), sy = Math.max(0.02, ...t.map(p => Math.abs(p.y)));
  const R = Math.min(W, H) * (compact ? 0.34 : 0.3), band = compact ? 10 : 16, weak = 0.25;
  const ang = (p: { x: number; y: number }) => Math.atan2(p.y / sy, p.x / sx), mag = (p: { x: number; y: number }) => Math.min(1, Math.hypot(p.x / sx, p.y / sy));
  const P = (a: number, r: number) => [cx + r * Math.cos(a), cy - r * Math.sin(a)] as const;
  const arc = (r: number, a0: number, a1: number) => { const [x0, y0] = P(a0, r), [x1, y1] = P(a1, r); return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 0 ${x1.toFixed(1)},${y1.toFixed(1)}`; };
  const deg = Math.PI / 180, fs = compact ? 10 : 14, sub = compact ? 0 : 11;
  const zones: [number, number, string, string, string, string, string, number][] = [
    [0, 0, "rgba(255,124,131,.24)", "Estanflación", "inflación ↑ · crecimiento ↓", "start", "#ff7c83", 90],
    [cx, 0, "rgba(245,161,58,.27)", "Boom inflacionario", "crecimiento ↑ · inflación ↑", "end", "#f5a13a", 0],
    [0, cy, "rgba(129,170,188,.22)", "Crisis deflacionaria", "crecimiento ↓ · inflación ↓", "start", "#81aabc", 180],
    [cx, cy, "rgba(86,219,160,.23)", "Boom desinflacionario", "crecimiento ↑ · inflación ↓", "end", "#56dba0", 270],
  ];
  const last = t[t.length - 1], la = ang(last), lm = mag(last), marks = new Set(regime.events.map(e => e.d));
  const label = (d: string) => d ? new Date(`${d.slice(0, 7)}-15T00:00:00Z`).toLocaleDateString("es-ES", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(".", "") : "";
  return <svg className="h-quad" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cuadrante de régimen: ${regime.name}${regime.pending ? `, posible cambio a ${regime.pending}` : ""}. Fuerza de la señal ${Math.round(lm * 100)} %`}>
    <defs><marker id="qa" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--muted)" /></marker></defs>
    {zones.map(([x, y, f, l, s, a]) => {
      const ax = a === "start" ? x + 10 : x + cx - 10, top = y === 0, ay = top ? fs + 8 : y + cy - (sub ? 26 : 8);
      return <g key={l}><rect x={x} y={y} width={cx} height={cy} fill={f} />
        <text x={ax} y={ay} textAnchor={a as "start" | "end"} fill="var(--text)" fontSize={fs} fontWeight={500}>{l}</text>
        {sub > 0 && <text x={ax} y={ay + 15} textAnchor={a as "start" | "end"} fill="var(--muted)" fontSize={sub}>{s}</text>}</g>;
    })}
    <line x1={0} x2={W} y1={cy} y2={cy} stroke="var(--line)" /><line x1={cx} x2={cx} y1={0} y2={H} stroke="var(--line)" />
    {!compact && <><text x={W - 8} y={cy + 32} textAnchor="end" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">crecimiento →</text><text x={cx + 6} y={44} fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">↑ inflación</text></>}
    {/* Carril del reloj: un arco por cuadrante, en el orden del ciclo */}
    <circle cx={cx} cy={cy} r={R + band} fill="var(--bg)" opacity={0.55} />
    {zones.map(([, , , l, , , col, a0]) => <path key={l} d={arc(R, (a0 + 2) * deg, (a0 + 88) * deg)} stroke={col} strokeWidth={band} fill="none" opacity={0.38} />)}
    {!compact && [20, 110, 200, 290].map(a => <path key={a} d={arc(R - band - 6, a * deg, (a + 16) * deg)} stroke="var(--muted)" strokeWidth={1.2} fill="none" markerEnd="url(#qa)" />)}
    <circle cx={cx} cy={cy} r={(R - band / 2) * weak} fill="none" stroke="var(--line)" strokeDasharray="3 4" />
    {!compact && <text x={cx} y={cy + (R - band / 2) * weak + 13} textAnchor="middle" fontSize={9} fill="var(--muted)" fontFamily="var(--font-mono)">señal débil</text>}
    {/* Aguja: dirección y fuerza de la señal de hoy */}
    {(() => { const [x, y] = P(la, (R - band / 2) * Math.max(0.08, lm)); return <g><line x1={cx} y1={cy} x2={x} y2={y} stroke="var(--amber)" strokeWidth={compact ? 2 : 2.5} strokeLinecap="round" /><circle cx={cx} cy={cy} r={3} fill="var(--amber)" /></g>; })()}
    {/* Estela sobre el carril: más tenue cuanto más antigua */}
    {t.map((p, i) => { const L = i === t.length - 1, [x, y] = P(ang(p), R), op = L ? 1 : 0.3 + 0.6 * i / Math.max(1, t.length - 1);
      return <circle key={p.d || i} cx={x} cy={y} r={L ? (compact ? 6 : 8) : (compact ? 2.5 : 4)} fill={L ? "var(--amber)" : "var(--bg)"} stroke="var(--amber)" strokeWidth={1.5} opacity={op} />; })}
    {/* Fechas importantes fuera del carril, con su línea guía y separadas para que no se pisen */}
    {!compact && (() => {
      const RL = R + band + 22, gap = 17;
      const items = t.map((p, i) => ({ p, i, a: ang(p), L: i === t.length - 1 })).filter(o => o.L || marks.has(o.p.d))
        .map(o => ({ ...o, right: Math.cos(o.a) >= 0, x: cx + RL * Math.cos(o.a), y: cy - RL * Math.sin(o.a) }));
      for (const side of [true, false]) {
        const s = items.filter(o => o.right === side).sort((a, b) => a.y - b.y);
        for (let k = 1; k < s.length; k++) if (s[k].y - s[k - 1].y < gap) s[k].y = s[k - 1].y + gap;
      }
      return items.map(o => { const [px, py] = P(o.a, R + band / 2 + 2), tx = o.x + (o.right ? 6 : -6);
        return <g key={o.p.d}>
          <polyline points={`${px.toFixed(1)},${py.toFixed(1)} ${o.x.toFixed(1)},${o.y.toFixed(1)} ${(o.x + (o.right ? 3 : -3)).toFixed(1)},${o.y.toFixed(1)}`} fill="none" stroke={o.L ? "var(--amber)" : "var(--muted)"} strokeWidth={1} opacity={o.L ? 0.9 : 0.6} />
          <text x={tx} y={o.y + 4} textAnchor={o.right ? "start" : "end"} fontSize={o.L ? 12 : 11} fontWeight={o.L ? 600 : 400} fill={o.L ? "var(--amber)" : "var(--muted)"} fontFamily="var(--font-mono)">{o.L ? `último dato · ${label(o.p.d)}` : label(o.p.d)}</text>
        </g>; });
    })()}
  </svg>;
}

export function Bars({ items, height = 90, width = 300, label, refs = [] }: { items: { label?: string; values: number[]; colors: string[] }[]; height?: number; width?: number; label: string; refs?: { value: number; text: string; color: string }[] }) {
  const W = width, H = height, max = Math.max(1, ...items.flatMap(g => g.values.map(Math.abs))), zero = H / 2, n = items.length;
  return <svg className="h-spark" style={{ height }} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
    <line x1={0} x2={W} y1={zero} y2={zero} stroke="var(--line)" />
    {refs.filter(r => Math.abs(r.value) <= max).map(r => { const y = zero - (H / 2 - 14) * r.value / max; return <g key={r.text}><line x1={0} x2={W} y1={y} y2={y} stroke={`var(${r.color})`} strokeDasharray="4 3" strokeWidth={0.8} /><text x={W - 2} y={y - 3} textAnchor="end" fontSize={8} fill={`var(${r.color})`} fontFamily="var(--font-mono)">{r.text}</text></g>; })}
    {items.map((g, i) => { const bw = (W - 10) / n; return <g key={i}>
      {g.values.map((v, j) => { const w = bw / g.values.length - 3, x = 5 + i * bw + j * (w + 2), h = (H / 2 - 14) * Math.abs(v) / max; return <rect key={j} x={x} y={v >= 0 ? zero - h : zero} width={Math.max(w, 1)} height={Math.max(h, 1)} rx={1} style={{ fill: `var(${g.colors[j]})` }} />; })}
      {g.label && <text x={5 + i * bw + bw / 2} y={H - 2} textAnchor="middle" fontSize={9} fill="var(--muted)" fontFamily="var(--font-mono)">{g.label}</text>}
    </g>; })}
  </svg>;
}

/** Indicador tipo velocímetro: semicírculo rojo · ámbar · verde y aguja (0 = izquierda, 1 = derecha). */
export function Dial({ pos, ends, label }: { pos: number; ends: [string, string]; label: string }) {
  const R = 70, cx = 90, cy = 84, pt = (t: number, r = R) => [cx - r * Math.cos(Math.PI * t), cy - r * Math.sin(Math.PI * t)];
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M${x1.toFixed(1)},${y1.toFixed(1)} A${R},${R} 0 0 1 ${x2.toFixed(1)},${y2.toFixed(1)}`; };
  const [nx, ny] = pt(pos, R - 12);
  return <svg viewBox="0 0 180 104" className="h-dial" role="img" aria-label={label}>
    <path d={arc(0, 0.33)} stroke="var(--bear)" strokeWidth={12} fill="none" />
    <path d={arc(0.335, 0.665)} stroke="var(--warn)" strokeWidth={12} fill="none" />
    <path d={arc(0.67, 1)} stroke="var(--bull)" strokeWidth={12} fill="none" />
    <line x1={cx} y1={cy} x2={nx} y2={ny} stroke="var(--text)" strokeWidth={3} strokeLinecap="round" />
    <circle cx={cx} cy={cy} r={5} fill="var(--text)" />
    <text x={cx - R} y={102} textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">{ends[0]}</text>
    <text x={cx + R} y={102} textAnchor="middle" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">{ends[1]}</text>
  </svg>;
}
