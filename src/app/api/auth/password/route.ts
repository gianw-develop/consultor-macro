import { NextResponse } from "next/server";
import { emailAllowed, sameOrigin } from "../../../../shared/server/auth-config";
import { requestAuth } from "../../../../shared/server/supabase-request";

/** Cambiar la clave de la cuenta autorizada (mínimo 8 caracteres). */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const auth = requestAuth(request);
  if (!auth) return NextResponse.json({ error: "Acceso no disponible." }, { status: 503 });
  const user = await auth.user();
  if (!user || !emailAllowed(user.email)) return auth.apply(NextResponse.json({ error: "Se requiere una cuenta autorizada." }, { status: 401 }));
  const raw = await request.text();
  if (raw.length > 2000) return NextResponse.json({ error: "Solicitud demasiado grande." }, { status: 413 });
  let input: unknown; try { input = JSON.parse(raw); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const { password } = (input ?? {}) as Record<string, unknown>;
  if (typeof password !== "string" || password.length < 8 || password.length > 128)
    return auth.apply(NextResponse.json({ error: "La clave debe tener entre 8 y 128 caracteres." }, { status: 400 }));
  const { error } = await auth.client.auth.updateUser({ password });
  if (error) {
    console.info(`[ajustes] cambio de clave rechazado: ${error.status ?? "?"} ${error.code ?? error.name}`);
    const msg = error.code === "same_password" ? "La nueva clave es igual a la actual."
      : error.code === "weak_password" ? "Clave demasiado débil: usa letras, números y símbolos."
      : error.code === "reauthentication_needed" ? "Por seguridad, sal y vuelve a entrar antes de cambiar la clave."
      : "No se pudo cambiar la clave.";
    return auth.apply(NextResponse.json({ error: msg }, { status: 400 }));
  }
  return auth.apply(NextResponse.json({ ok: true }));
}
