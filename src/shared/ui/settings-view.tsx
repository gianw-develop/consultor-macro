"use client";
/** Ajustes de AWNexus: cuenta, Face ID (llaves de acceso), clave, app de iPhone y calculadora. */
import { useCallback, useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import "../../modules/hunter/ui/hunter.css";

const FLAG = "awn-passkey";
const noop = () => () => {};
const local = { get(k: string) { try { return localStorage.getItem(k); } catch { return null; } }, set(k: string, v: string | null) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } } };
type Key = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };
const when = (d?: string) => d ? new Date(d).toLocaleString("es-ES", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";

export function SettingsView({ email, supabaseUrl, supabaseKey }: { email: string; supabaseUrl?: string; supabaseKey?: string }) {
  const supported = useSyncExternalStore(noop, () => !!window.PublicKeyCredential, () => false);
  const [keys, setKeys] = useState<Key[] | null>(null);
  const [onDevice, setOnDevice] = useState(() => false);
  const [faceMsg, setFaceMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [capital, setCapital] = useState("");

  const client = useCallback(async (): Promise<SupabaseClient> => {
    if (!supabaseUrl || !supabaseKey) throw new Error("Acceso no configurado");
    const r = await fetch("/api/auth/passkey", { method: "POST" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? "Sesión no disponible");
    const c = createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
    const s = await c.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
    if (s.error) throw new Error("Sesión no válida. Vuelve a entrar");
    return c;
  }, [supabaseUrl, supabaseKey]);

  const loadKeys = useCallback(async () => {
    try { const c = await client(); const { data, error } = await c.auth.passkey.list(); if (error) throw error; setKeys((data ?? []) as Key[]); }
    catch { setKeys([]); setFaceMsg("No se pudo leer la lista de dispositivos."); }
  }, [client]);

  useEffect(() => {
    const t = setTimeout(() => { setOnDevice(local.get(FLAG) === "1"); setCapital(local.get("awn-calc-capital") ?? "200000"); void loadKeys(); }, 0);
    return () => clearTimeout(t);
  }, [loadKeys]);

  async function activate() {
    setBusy(true); setFaceMsg("");
    try {
      const c = await client();
      const { error } = await c.auth.registerPasskey();
      if (error) throw new Error(/cancel|abort|NotAllowed/i.test(error.message ?? "") ? "Cancelado." : "No se pudo activar Face ID.");
      local.set(FLAG, "1"); setOnDevice(true); setFaceMsg("Face ID activado en este dispositivo."); await loadKeys();
    } catch (e) { setFaceMsg(e instanceof Error ? e.message : "Error"); }
    setBusy(false);
  }

  async function remove(k: Key) {
    setBusy(true); setFaceMsg("");
    try {
      const c = await client();
      const { error } = await c.auth.passkey.delete({ passkeyId: k.id });
      if (error) throw error;
      setFaceMsg("Dispositivo eliminado. Si era este, borra también la llave en Ajustes → Contraseñas del iPhone.");
      await loadKeys();
    } catch { setFaceMsg("No se pudo eliminar."); }
    setBusy(false);
  }

  async function changePassword(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); setPwMsg(null);
    const f = new FormData(e.currentTarget), a = String(f.get("pw1") ?? ""), b = String(f.get("pw2") ?? "");
    if (a.length < 8) return setPwMsg({ ok: false, text: "Mínimo 8 caracteres." });
    if (a !== b) return setPwMsg({ ok: false, text: "Las dos claves no coinciden." });
    setBusy(true);
    try {
      const r = await fetch("/api/auth/password", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: a }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "No se pudo cambiar la clave.");
      setPwMsg({ ok: true, text: "Clave cambiada." }); (e.target as HTMLFormElement).reset();
    } catch (err) { setPwMsg({ ok: false, text: err instanceof Error ? err.message : "Error" }); }
    setBusy(false);
  }

  async function logout() {
    setBusy(true);
    await fetch("/api/auth/sign-out", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }).catch(() => null);
    try { const r = await fetch("/api/auth/logout", { method: "POST" }); if (!r.ok) throw new Error(); window.location.replace("/acceso"); } catch { setBusy(false); }
  }

  return <main id="main-content" className="main-content">
    <div className="hunter" style={{ marginTop: 16, maxWidth: 820 }}>
      <section><div className="eyebrow">AWNexus</div><h1>Ajustes</h1></section>

      <section aria-labelledby="s1" className="h-panel">
        <h2 id="s1">Cuenta</h2>
        <div className="c-drow"><span>Correo</span><b style={{ fontWeight: 400 }}>{email}</b></div>
        <button className="h-next" onClick={logout} disabled={busy}>Cerrar sesión</button>
      </section>

      <section aria-labelledby="s2" className="h-panel">
        <h2 id="s2">Face ID y llaves de acceso</h2>
        <p className="muted">Entra con la cara o la huella, sin correo ni clave. Se activa una vez en cada dispositivo.</p>
        <div className="c-drow"><span>Este dispositivo</span><b className={onDevice ? "bull" : "warn"}>{onDevice ? "Activado" : supported ? "Sin activar" : "No compatible"}</b></div>
        {supported && <button className="h-cta" onClick={activate} disabled={busy}>{busy ? "Un momento…" : onDevice ? "Activar de nuevo en este dispositivo" : "Activar Face ID en este dispositivo"}</button>}
        <h3 style={{ fontSize: 15, marginTop: 6 }}>Dispositivos con Face ID</h3>
        {keys === null ? <p className="muted">Cargando…</p> : keys.length === 0 ? <p className="muted">Ninguno todavía.</p> :
          keys.map(k => <div key={k.id} className="c-drow"><span>{k.friendly_name || "Llave de acceso"}</span><button className="h-mini-btn" onClick={() => remove(k)} disabled={busy}>Eliminar</button><small>Creada {when(k.created_at)} · último uso {when(k.last_used_at)}</small></div>)}
        {faceMsg && <p className="h-today" role="status">{faceMsg}</p>}
      </section>

      <section aria-labelledby="s3" className="h-panel">
        <h2 id="s3">Cambiar clave</h2>
        <form onSubmit={changePassword} className="calc-form" style={{ display: "grid", gap: 10 }}>
          <label>Nueva clave<input className="h-input" type="password" name="pw1" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <label>Repite la clave<input className="h-input" type="password" name="pw2" autoComplete="new-password" minLength={8} maxLength={128} required /></label>
          <button className="h-cta" disabled={busy}>Guardar clave</button>
        </form>
        {pwMsg && <p className="h-today" role="status" style={{ color: pwMsg.ok ? "var(--bull)" : "var(--bear)" }}>{pwMsg.text}</p>}
      </section>

      <section aria-labelledby="s4" className="h-panel">
        <h2 id="s4">Calculadora</h2>
        <label className="calc-form" style={{ display: "grid", gap: 6 }}>Capital por defecto (USD)
          <input className="h-input" inputMode="decimal" value={capital} onChange={e => { setCapital(e.target.value); local.set("awn-calc-capital", e.target.value || null); }} />
        </label>
        <button className="h-mini-btn" onClick={() => { ["US500.cash", "US100.cash", "US30.cash", "XAUUSD"].forEach(i => local.set(`awn-vpp-${i}`, null)); setFaceMsg(""); }}>Restablecer los valores por punto de los CFD</button>
        <p className="muted" style={{ fontSize: 13 }}>Se guardan solo en este dispositivo.</p>
      </section>

      <section aria-labelledby="s5" className="h-panel">
        <h2 id="s5">AWNexus en el iPhone</h2>
        <p>En Safari, abre consultormacro.com → botón <b>Compartir</b> → <b>Añadir a pantalla de inicio</b>. Se abrirá a pantalla completa, como una app.</p>
      </section>

      <section aria-labelledby="s6" className="h-panel">
        <h2 id="s6">Datos</h2>
        <p className="muted">FRED (Reserva Federal de St. Louis), OCDE y Yahoo Finance. Precios cada 15 minutos; datos económicos el día de su publicación; amplitud del S&amp;P 500 al cierre.</p>
      </section>
    </div>
  </main>;
}
