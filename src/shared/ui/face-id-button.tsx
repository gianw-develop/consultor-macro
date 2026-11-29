"use client";
/** Botón «Activar Face ID» dentro de la web: registra una llave de acceso en este dispositivo. */
import { useState, useSyncExternalStore } from "react";
import { createClient } from "@supabase/supabase-js";

const FLAG = "awn-passkey";
const read = () => { try { return localStorage.getItem(FLAG) === "1"; } catch { return false; } };
const noop = () => () => {};

export function FaceIdButton({ supabaseUrl, supabaseKey }: { supabaseUrl?: string; supabaseKey?: string }) {
  const supported = useSyncExternalStore(noop, () => !!window.PublicKeyCredential, () => false);
  const stored = useSyncExternalStore(noop, read, () => true);
  const [state, setState] = useState<"idle" | "busy" | "done" | "error">("idle");
  const [error, setError] = useState("");
  if (!supported || !supabaseUrl || !supabaseKey || (stored && state !== "done")) return null;

  async function activate() {
    setState("busy"); setError("");
    try {
      const r = await fetch("/api/auth/passkey", { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Sesión no disponible");
      const supabase = createClient(supabaseUrl!, supabaseKey!, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
      const s = await supabase.auth.setSession({ access_token: j.access_token, refresh_token: j.refresh_token });
      if (s.error) throw new Error("Sesión no válida. Vuelve a entrar");
      const { error } = await supabase.auth.registerPasskey();
      if (error) throw new Error(error.message?.includes("cancel") || error.message?.includes("abort") ? "Cancelado" : "No se pudo activar Face ID");
      try { localStorage.setItem(FLAG, "1"); } catch { /* sin almacenamiento */ }
      setState("done");
    } catch (e) { setError(e instanceof Error ? e.message : "Error"); setState("error"); }
  }

  return <button className="faceid-btn" onClick={activate} disabled={state === "busy" || state === "done"} title={error || undefined}>
    {state === "done" ? "✓ Face ID activo" : state === "busy" ? "Activando…" : state === "error" ? `Face ID · ${error}` : "Activar Face ID"}
  </button>;
}
