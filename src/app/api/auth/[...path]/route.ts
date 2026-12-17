import { NextRequest, NextResponse } from "next/server";
import { emailAllowed, sameOrigin } from "../../../../shared/server/auth-config";
import { AUTH_ROUTES, getAuth } from "../../../../shared/server/auth";

/**
 * Login propio (Better Auth en Cloudflare D1). Solo las rutas necesarias, mismo origen, cuerpo ≤ 8 KB
 * y solo los correos autorizados pueden pedir o usar un código.
 */
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ path: string[] }> };
const noStore = (r: Response) => { const out = new Response(r.body, r); out.headers.set("Cache-Control", "private, no-store"); return out; };
const notFound = () => noStore(NextResponse.json({ error: "No encontrado." }, { status: 404 }));

export async function GET(request: NextRequest, ctx: Ctx) {
  const path = (await ctx.params).path.join("/"), auth = getAuth(request.headers.get("host"));
  if (!auth || !(AUTH_ROUTES.GET as readonly string[]).includes(path)) return notFound();
  return noStore(await auth.handler(request));
}

export async function POST(request: NextRequest, ctx: Ctx) {
  const path = (await ctx.params).path.join("/"), auth = getAuth(request.headers.get("host"));
  if (!auth || !(AUTH_ROUTES.POST as readonly string[]).includes(path)) return notFound();
  if (!sameOrigin(request)) return noStore(NextResponse.json({ error: "Origen no permitido." }, { status: 403 }));
  const raw = await request.text();
  if (raw.length > 8192) return noStore(NextResponse.json({ error: "Solicitud demasiado grande." }, { status: 413 }));
  if (path === "email-otp/send-verification-otp" || path === "sign-in/email-otp") {
    let email = "";
    try { email = String((JSON.parse(raw) as { email?: unknown }).email ?? "").trim().toLowerCase(); } catch { return noStore(NextResponse.json({ error: "Solicitud inválida." }, { status: 400 })); }
    // Correo no autorizado: misma respuesta que si se hubiera enviado, sin enviar nada.
    if (!emailAllowed(email)) return noStore(path.startsWith("email-otp") ? NextResponse.json({ success: true }) : NextResponse.json({ error: "Código incorrecto o caducado." }, { status: 401 }));
  }
  return noStore(await auth.handler(new Request(request.url, { method: "POST", headers: request.headers, body: raw })));
}
