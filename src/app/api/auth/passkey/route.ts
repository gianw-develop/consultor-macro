import { NextResponse } from "next/server";
import { emailAllowed, sameOrigin } from "../../../../shared/server/auth-config";
import { requestAuth } from "../../../../shared/server/supabase-request";

/**
 * Para activar Face ID desde dentro de la web: entrega la sesión actual al navegador
 * solo durante el registro de la llave de acceso. Exige mismo origen, POST y un correo autorizado.
 */
export async function POST(request: Request) {
  if (!sameOrigin(request)) return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  const auth = requestAuth(request);
  if (!auth) return NextResponse.json({ error: "Acceso no disponible." }, { status: 503 });
  const user = await auth.user();
  if (!user || !emailAllowed(user.email)) return auth.apply(NextResponse.json({ error: "Se requiere una cuenta autorizada." }, { status: 401 }));
  const { data } = await auth.client.auth.getSession();
  if (!data.session) return auth.apply(NextResponse.json({ error: "Sesión caducada. Vuelve a entrar." }, { status: 401 }));
  return auth.apply(NextResponse.json({ access_token: data.session.access_token, refresh_token: data.session.refresh_token }));
}
