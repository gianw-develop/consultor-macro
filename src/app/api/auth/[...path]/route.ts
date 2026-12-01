import { NextRequest, NextResponse } from "next/server";
import { emailAllowed, sameOrigin } from "../../../../shared/server/auth-config";
import { NEON_ROUTES, neonHandlers } from "../../../../shared/server/neon-auth";

/**
 * Neon Auth (código por correo). Solo las rutas necesarias, mismo origen, cuerpo ≤ 4 KB
 * y solo los correos autorizados pueden pedir código.
 */
type Ctx = { params: Promise<{ path: string[] }> };
const noStore = (r: Response) => { r.headers.set("Cache-Control", "private, no-store"); return r; };
const notFound = () => noStore(NextResponse.json({ error: "No encontrado." }, { status: 404 }));

export async function GET(request: NextRequest, ctx: Ctx) {
  const path = (await ctx.params).path.join("/");
  if (!neonHandlers || !(NEON_ROUTES.GET as readonly string[]).includes(path)) return notFound();
  return noStore(await neonHandlers.GET(request, ctx));
}

export async function POST(request: NextRequest, ctx: Ctx) {
  const path = (await ctx.params).path.join("/");
  if (!neonHandlers || !(NEON_ROUTES.POST as readonly string[]).includes(path)) return notFound();
  if (!sameOrigin(request)) return noStore(NextResponse.json({ error: "Origen no permitido." }, { status: 403 }));
  const raw = await request.text();
  if (raw.length > 4096) return noStore(NextResponse.json({ error: "Solicitud demasiado grande." }, { status: 413 }));
  if (path !== "sign-out") {
    let email = "";
    try { email = String((JSON.parse(raw) as { email?: unknown }).email ?? "").trim().toLowerCase(); } catch { return noStore(NextResponse.json({ error: "Solicitud inválida." }, { status: 400 })); }
    // Correo no autorizado: misma respuesta que si se hubiera enviado, sin enviar nada.
    if (!emailAllowed(email)) return noStore(path.startsWith("email-otp") ? NextResponse.json({ success: true }) : NextResponse.json({ error: "Código incorrecto o caducado." }, { status: 401 }));
  }
  const forward = new NextRequest(request.url, { method: "POST", headers: request.headers, body: raw });
  return noStore(await neonHandlers.POST(forward, ctx));
}
