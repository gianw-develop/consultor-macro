import { NextResponse } from "next/server";
import { emailAllowed, sameOrigin } from "../../../../shared/server/auth-config";
import { requestAuth } from "../../../../shared/server/supabase-request";

/**
 * Recibe la sesión obtenida en el navegador (código por correo o Face ID) y la guarda en cookies
 * httpOnly del servidor. Solo se acepta si el correo está en la lista autorizada.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const auth = requestAuth(request);
  if (!auth) return NextResponse.json({ error: "Acceso no disponible." }, { status: 503 });
  const raw = await request.text();
  if (raw.length > 20000) return NextResponse.json({ error: "Solicitud demasiado grande." }, { status: 413 });
  let input: unknown; try { input = JSON.parse(raw); } catch { return NextResponse.json({ error: "Solicitud inválida." }, { status: 400 }); }
  const { access_token, refresh_token } = (input ?? {}) as Record<string, unknown>;
  if (typeof access_token !== "string" || typeof refresh_token !== "string" || access_token.length > 8000 || refresh_token.length > 2000)
    return NextResponse.json({ error: "Sesión inválida." }, { status: 400 });
  const { data, error } = await auth.client.auth.setSession({ access_token, refresh_token });
  if (error || !data.user || !emailAllowed(data.user.email)) {
    await auth.client.auth.signOut({ scope: "local" }).catch(() => null);
    return auth.apply(NextResponse.json({ error: "Acceso no autorizado." }, { status: 401 }));
  }
  return auth.apply(NextResponse.json({ ok: true }));
}
