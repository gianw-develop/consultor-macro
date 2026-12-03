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

const monthLabel = (d: string) => d ? new Date(`${d.slice(0, 7)}-15T00:00:00Z`).toLocaleDateString("es-ES", { month: "short", year: "2-digit", timeZone: "UTC" }).replace(".", "") : "";

export function Quadrant({ regime, compact = false }: { regime: Reading["regime"]; compact?: boolean }) {
  const W = compact ? 300 : 520, H = compact ? 200 : 380, cx = W / 2, cy = H / 2, pad = compact ? 14 : 26;
  const t = regime.trail.length ? regime.trail : [{ d: "", x: regime.x, y: regime.y }];
  const mx = Math.max(0.05, ...t.map(p => Math.abs(p.x))) * 1.6, my = Math.max(0.05, ...t.map(p => Math.abs(p.y))) * 1.4;
  const X = (v: number) => cx + (W / 2 - pad) * v / mx, Y = (v: number) => cy - (H / 2 - pad) * v / my;
  const fs = compact ? 10 : 14, sub = compact ? 0 : 11;
  const zones: [number, number, string, string, string, string][] = [
    [0, 0, "rgba(255,124,131,.10)", "Estanflación", "inflación ↑ · crecimiento ↓", "start"],
    [cx, 0, "rgba(245,161,58,.13)", "Boom inflacionario", "crecimiento ↑ · inflación ↑", "end"],
    [0, cy, "rgba(129,170,188,.08)", "Recesión deflacionaria", "crecimiento ↓ · inflación ↓", "start"],
    [cx, cy, "rgba(86,219,160,.09)", "Boom desinflacionario", "crecimiento ↑ · inflación ↓", "end"],
  ];
  const pts = t.map(p => [X(p.x), Y(p.y)] as const);
  return <svg className="h-quad" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Cuadrante de régimen: ${regime.name}${regime.toward ? `, desplazándose hacia ${regime.toward}` : ""}`}>
    {zones.map(([x, y, f, l, s, a]) => {
      const ax = a === "start" ? x + 10 : x + cx - 10, top = y === 0, ay = top ? fs + 8 : y + cy - (sub ? 26 : 8);
      return <g key={l}><rect x={x} y={y} width={cx} height={cy} fill={f} />
        <text x={ax} y={ay} textAnchor={a as "start" | "end"} fill="var(--text)" fontSize={fs} fontWeight={500}>{l}</text>
        {sub > 0 && <text x={ax} y={ay + 15} textAnchor={a as "start" | "end"} fill="var(--muted)" fontSize={sub}>{s}</text>}</g>;
    })}
    <line x1={0} x2={W} y1={cy} y2={cy} stroke="var(--line)" /><line x1={cx} x2={cx} y1={0} y2={H} stroke="var(--line)" />
    {!compact && <><text x={W - 8} y={cy + 15} textAnchor="end" fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">crecimiento →</text><text x={cx + 6} y={44} fontSize={10} fill="var(--muted)" fontFamily="var(--font-mono)">↑ inflación</text></>}
    <defs><marker id="qa" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0 L8,4 L0,8 z" fill="var(--amber)" /></marker></defs>
    {/* La estela avanza en el tiempo: cada tramo con su flecha, más tenue cuanto más antiguo. */}
    {pts.slice(1).map((p, i) => { const a = pts[i], op = 0.3 + 0.7 * (i + 1) / Math.max(1, pts.length - 1); const mx2 = (a[0] + p[0]) / 2, my2 = (a[1] + p[1]) / 2; return <g key={i} opacity={op}>
      <line x1={a[0]} y1={a[1]} x2={mx2} y2={my2} stroke="var(--amber)" strokeWidth={1.5} markerEnd={compact ? undefined : "url(#qa)"} />
      <line x1={mx2} y1={my2} x2={p[0]} y2={p[1]} stroke="var(--amber)" strokeWidth={1.5} /></g>; })}
    {pts.map((p, i) => { const L = i === pts.length - 1, shift = !compact && i > 0 && regime.shifts.some(s => s.d === t[i].d); const op = L ? 1 : 0.35 + 0.65 * i / Math.max(1, pts.length - 1);
      return <g key={i} opacity={op}><circle cx={p[0]} cy={p[1]} r={L ? (compact ? 5 : 7) : (compact ? 2.2 : 3.5)} fill={L ? "var(--amber)" : "var(--bg)"} stroke="var(--amber)" strokeWidth={1.5} />
      {(L || (i === 0 && !compact) || shift) && <text x={p[0] + 10} y={p[1] + 4} fontSize={11} fill="var(--text)" fontFamily="var(--font-mono)">{L ? "hoy " : ""}{monthLabel(t[i].d)}</text>}</g>; })}
  </svg>;
}

export function Bars({ items, height = 90, label }: { items: { label?: string; values: number[]; colors: string[] }[]; height?: number; label: string }) {
  const W = 300, H = height, max = Math.max(1, ...items.flatMap(g => g.values.map(Math.abs))), zero = H / 2, n = items.length;
  return <svg className="h-spark" style={{ height }} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
    <line x1={0} x2={W} y1={zero} y2={zero} stroke="var(--line)" />
    {items.map((g, i) => { const bw = (W - 10) / n; return <g key={i}>
      {g.values.map((v, j) => { const w = bw / g.values.length - 3, x = 5 + i * bw + j * (w + 2), h = (H / 2 - 14) * Math.abs(v) / max; return <rect key={j} x={x} y={v >= 0 ? zero - h : zero} width={Math.max(w, 1)} height={Math.max(h, 1)} rx={1} style={{ fill: `var(${g.colors[j]})` }} />; })}
      {g.label && <text x={5 + i * bw + bw / 2} y={H - 2} textAnchor="middle" fontSize={9} fill="var(--muted)" fontFamily="var(--font-mono)">{g.label}</text>}
    </g>; })}
  </svg>;
}
