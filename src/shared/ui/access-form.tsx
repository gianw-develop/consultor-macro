"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { createClient, type Session } from "@supabase/supabase-js";
import { Brand } from "./brand";
import { DotMatrix } from "./dot-matrix";
import "./access.css";

const NOTICE: Record<string, string> = { "enlace-invalido": "ENLACE CADUCADO" };
type Mode = "email" | "code" | "password" | "offer";
const PASSKEY_FLAG = "awn-passkey";
const flag = { get() { try { return localStorage.getItem(PASSKEY_FLAG) === "1"; } catch { return false; } }, set() { try { localStorage.setItem(PASSKEY_FLAG, "1"); } catch { /* sin almacenamiento */ } } };

/** Código en 6 cuadros (uno por cifra). Es un solo campo por dentro: autorrelleno del iPhone y pegar siguen funcionando. */
function OtpInput({ disabled }: { disabled: boolean }) {
  const [code, setCode] = useState("");
  const ref = useRef<HTMLInputElement>(null), tried = useRef("");
  const at = Math.min(code.length, 5);
  // Con las 6 cifras (escritas, pegadas o autorrellenadas) entra solo, una vez por código.
  useEffect(() => {
    if (code.length !== 6 || disabled || tried.current === code) return;
    tried.current = code;
    ref.current?.form?.requestSubmit();
  }, [code, disabled]);
  return <div className="term-otp">
    <input ref={ref} id="term-code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" title="Código de 6 cifras" maxLength={6} required disabled={disabled} autoFocus
      value={code} onChange={e => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} aria-label="Código de 6 cifras" />
    {Array.from({ length: 6 }, (_, i) => <span key={i} aria-hidden="true" className={`term-otp-box${code[i] ? " full" : ""}${i === at ? " on" : ""}`}>{code[i] ?? ""}</span>)}
  </div>;
}

export function AccessForm({ configured, destination = "/annienexus", notice, supabaseUrl, supabaseKey, codeByEmail = false }: { configured: boolean; destination?: string; notice?: string; supabaseUrl?: string; supabaseKey?: string; codeByEmail?: boolean }) {
  const [message, setMessage] = useState(notice ? NOTICE[notice] ?? "" : "");
  const [busy, setBusy] = useState(false);
  const [granted, setGranted] = useState(false);
  const [clock, setClock] = useState("");
  const [mode, setMode] = useState<Mode>("email");
  const [email, setEmail] = useState("");
  const noop = () => () => {};
  const passkeys = useSyncExternalStore(noop, () => !!window.PublicKeyCredential, () => false);
  const hasPasskey = useSyncExternalStore(noop, flag.get, () => false);
  // Cliente del navegador sin persistencia: la sesión se entrega al servidor, que la guarda en cookies httpOnly.
  const supabase = useMemo(() => supabaseUrl && supabaseKey ? createClient(supabaseUrl, supabaseKey, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }) : null, [supabaseUrl, supabaseKey]);

  useEffect(() => {
    const tick = () => setClock(new Intl.DateTimeFormat("es-ES", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "America/New_York", hour12: false }).format(new Date()));
    const t = setInterval(tick, 1000); const first = setTimeout(tick, 0);
    return () => { clearInterval(t); clearTimeout(first); };
  }, []);

  // Enlace del correo: Supabase devuelve la sesión en el fragmento (#access_token=…). Se entrega al servidor y se borra de la barra.
  useEffect(() => {
    const hash = new URLSearchParams(window.location.hash.slice(1));
    const access_token = hash.get("access_token"), refresh_token = hash.get("refresh_token");
    if (!access_token || !refresh_token) return;
    history.replaceState(null, "", window.location.pathname + window.location.search);
    let cancelled = false;
    (async () => {
      try {
        const r = await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token, refresh_token }) });
        if (!r.ok) throw new Error("Enlace no válido");
        if (cancelled) return;
        // Con la sesión también en memoria se puede ofrecer activar Face ID en este dispositivo.
        if (supabase && window.PublicKeyCredential && !flag.get() && !(await supabase.auth.setSession({ access_token, refresh_token })).error) { setMessage(""); setMode("offer"); return; }
        setGranted(true); setTimeout(() => window.location.replace(destination), 600);
      } catch (error) { if (!cancelled) setMessage((error instanceof Error ? error.message : "Sin conexión").toUpperCase()); }
    })();
    return () => { cancelled = true; };
  }, [destination, supabase]);

  const fail = (error: unknown) => { setMessage((error instanceof Error && error.message ? error.message : "Sin conexión").toUpperCase().replace(/\.$/, "")); setBusy(false); };
  const go = () => { setGranted(true); setTimeout(() => window.location.replace(destination), 600); };
  async function handOff(session: Session | null) {
    if (!session) throw new Error("No se pudo iniciar la sesión");
    const r = await fetch("/api/auth/session", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ access_token: session.access_token, refresh_token: session.refresh_token }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? "Acceso no autorizado");
  }

  // Código de 6 cifras por correo (Neon Auth): el servidor solo lo envía a correos autorizados.
  const post = (path: string, body: object) => fetch(`/api/auth/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

  async function sendCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || (!supabase && !codeByEmail)) return;
    setBusy(true); setMessage("");
    if (codeByEmail) {
      try {
        const r = await post("email-otp/send-verification-otp", { email: email.trim().toLowerCase(), type: "sign-in" });
        if (!r.ok) throw new Error(r.status === 429 ? "Demasiados intentos. Espera unos minutos" : "No se pudo enviar el código");
        setMode("code"); setBusy(false);
      } catch (error) { fail(error); }
      return;
    }
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false, emailRedirectTo: `${window.location.origin}/acceso` } });
      if (error) throw new Error(error.status === 429 ? "Demasiados intentos. Espera unos minutos" : "No se pudo enviar el código");
      setMode("code"); setBusy(false); setMessage("");
    } catch (error) { fail(error); }
  }

  async function verifyCode(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy || (!supabase && !codeByEmail)) return;
    const token = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\D/g, "");
    setBusy(true); setMessage("");
    if (codeByEmail) {
      try {
        const r = await post("sign-in/email-otp", { email: email.trim().toLowerCase(), otp: token });
        if (!r.ok) throw new Error(r.status === 429 ? "Demasiados intentos. Espera unos minutos" : "Código incorrecto o caducado");
        go();
      } catch (error) { fail(error); }
      return;
    }
    if (!supabase) return;
    try {
      const { data, error } = await supabase.auth.verifyOtp({ email: email.trim().toLowerCase(), token, type: "email" });
      if (error) throw new Error("Código incorrecto o caducado");
      await handOff(data.session);
      if (passkeys && !hasPasskey) { setMode("offer"); setBusy(false); return; }
      go();
    } catch (error) { fail(error); }
  }

  async function faceId() {
    if (busy || !supabase) return;
    setBusy(true); setMessage("");
    try {
      const { data, error } = await supabase.auth.signInWithPasskey();
      if (error) throw new Error("Face ID no disponible. Entra con el código");
      await handOff(data.session); go();
    } catch (error) { fail(error); }
  }

  async function registerFaceId() {
    if (busy || !supabase) return;
    setBusy(true); setMessage("");
    try {
      const { error } = await supabase.auth.registerPasskey();
      if (error) throw new Error("No se pudo activar Face ID");
      flag.set(); go();
    } catch (error) { fail(error); }
  }

  async function password(e: FormEvent<HTMLFormElement>) {
    e.preventDefault(); if (busy) return;
    const data = new FormData(e.currentTarget);
    setBusy(true); setMessage("");
    try {
      const response = await fetch("/api/auth/entry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "login", email: String(data.get("email") ?? "").trim(), password: String(data.get("password") ?? "") }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      go();
    } catch (error) { fail(error); }
  }

  const disabled = busy || granted;
  return <main className="term-access" id="main-content">
    <DotMatrix />
    <div className="term-vignette" aria-hidden="true" />
    <section className="term-box" aria-labelledby="term-title">
      <header className="term-bar"><span>AWNEXUS TERMINAL</span><span className="term-clock" aria-label="Hora de Nueva York">NY {clock}</span></header>
      <div className="term-body">
        <span className="term-brand"><Brand /></span>
        <h1 id="term-title" className="sr-only">Acceso</h1>
        {!configured ? <p className="term-status err" role="status">ACCESO NO DISPONIBLE</p> : <>
          {mode === "email" && <form onSubmit={sendCode}>
            <label className="term-label" htmlFor="term-email">CORREO</label>
            <div className="term-field"><span aria-hidden="true">&gt;</span><input id="term-email" type="email" name="email" autoComplete="username webauthn" required value={email} onChange={e => setEmail(e.target.value)} disabled={disabled} autoFocus spellCheck={false} /><i className="term-caret" aria-hidden="true" /></div>
            <button className="term-go" disabled={disabled}>{busy ? "ENVIANDO…" : "ENVIAR CÓDIGO"} <kbd>↵</kbd></button>
            {passkeys && <button type="button" className="term-alt" onClick={faceId} disabled={disabled}>ENTRAR CON FACE ID</button>}
            <button type="button" className="term-link" onClick={() => { setMode("password"); setMessage(""); }} disabled={disabled}>Entrar con clave</button>
          </form>}
          {mode === "code" && <form onSubmit={verifyCode}>
            <p className="term-hint">Código de 6 dígitos enviado a {email.trim().toLowerCase()}</p>
            <label className="term-label" htmlFor="term-code">CÓDIGO</label>
            <OtpInput disabled={disabled} />
            <button className="term-go" disabled={disabled}>{busy ? "VERIFICANDO…" : "ENTRAR"} <kbd>↵</kbd></button>
            <button type="button" className="term-link" onClick={() => { setMode("email"); setMessage(""); }} disabled={disabled}>Cambiar correo o pedir otro código</button>
          </form>}
          {mode === "offer" && <div className="term-offer">
            <p className="term-hint">¿Activar Face ID en este dispositivo? La próxima vez entrarás sin código.</p>
            <button className="term-go" onClick={registerFaceId} disabled={disabled}>{busy ? "ACTIVANDO…" : "ACTIVAR FACE ID"}</button>
            <button type="button" className="term-link" onClick={go} disabled={disabled}>Ahora no</button>
          </div>}
          {mode === "password" && <form onSubmit={password}>
            <label className="term-label" htmlFor="term-email2">CORREO</label>
            <div className="term-field"><span aria-hidden="true">&gt;</span><input id="term-email2" type="email" name="email" autoComplete="username" required disabled={disabled} autoFocus spellCheck={false} /></div>
            <label className="term-label" htmlFor="term-password">CLAVE</label>
            <div className="term-field"><span aria-hidden="true">&gt;</span><input id="term-password" type="password" name="password" autoComplete="current-password" required maxLength={512} disabled={disabled} /><i className="term-caret" aria-hidden="true" /></div>
            <button className="term-go" disabled={disabled}>{busy ? "VERIFICANDO…" : "ENTRAR"} <kbd>↵</kbd></button>
            <button type="button" className="term-link" onClick={() => { setMode("email"); setMessage(""); }} disabled={disabled}>Entrar con código</button>
          </form>}
          {granted && <p className="term-status ok" role="status">■ ACCESO CONCEDIDO</p>}
          {message && <p className="term-status err" role="status">■ {message}</p>}
        </>}
      </div>
      <footer className="term-foot"><span>■ CONEXIÓN CIFRADA</span><span>SESIÓN PRIVADA</span></footer>
    </section>
  </main>;
}
