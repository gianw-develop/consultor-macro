// Se muestra al instante mientras llega una página que no estaba preparada.
export default function Loading() {
  return <main id="main-content" className="main-content" aria-busy="true">
    <div style={{ maxWidth: 1180, margin: "24px auto", display: "grid", gap: 14 }}>
      <div style={{ fontFamily: "var(--font-mono)", fontSize: 12, letterSpacing: ".12em", color: "var(--amber)" }}>CARGANDO…</div>
      {[70, 160, 120, 220].map((h, i) => <div key={i} style={{ height: h, borderRadius: 10, border: "1px solid var(--line)", background: "linear-gradient(90deg,#101418,#151b20,#101418)", opacity: .7 }} />)}
    </div>
  </main>;
}
