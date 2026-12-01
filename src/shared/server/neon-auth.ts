/**
 * Acceso con código de 6 cifras por correo (Neon Auth, «email OTP»), como en weillworks.com/gestion.
 * Solo se activa si existen NEON_AUTH_BASE_URL y NEON_AUTH_COOKIE_SECRET (32+ caracteres) en Vercel;
 * mientras tanto la web sigue con el acceso de Supabase (clave y Face ID), que además se mantiene como alternativa.
 */
import { NextRequest } from "next/server";
import { createNeonAuth } from "@neon/auth/next/server";
import { emailAllowed } from "./auth-config";

const baseUrl = process.env.NEON_AUTH_BASE_URL?.trim();
const secret = process.env.NEON_AUTH_COOKIE_SECRET?.trim();
export const neon = baseUrl && secret && secret.length >= 32 ? createNeonAuth({ baseUrl, cookies: { secret } }) : null;
export const neonHandlers = neon?.handler() ?? null;

/** Rutas de Neon Auth que se exponen; el resto devuelve 404. */
export const NEON_ROUTES = { POST: ["email-otp/send-verification-otp", "sign-in/email-otp", "sign-out"], GET: ["get-session"] } as const;
export const NEON_PUBLIC_PATHS = [...NEON_ROUTES.POST, ...NEON_ROUTES.GET].map(p => `/api/auth/${p}`);

/** Sesión de Neon de la petición (correo verificado y autorizado) y las cookies que la renuevan, o null. */
export async function neonUser(request: NextRequest): Promise<{ email: string; setCookies: string[] } | null> {
  if (!neonHandlers || !(request.headers.get("cookie") ?? "").includes("neon-auth")) return null;
  try {
    const url = new URL("/api/auth/get-session", request.url);
    const res = await neonHandlers.GET(new NextRequest(url, { headers: { cookie: request.headers.get("cookie") ?? "", "user-agent": request.headers.get("user-agent") ?? "" } }), { params: Promise.resolve({ path: ["get-session"] }) });
    if (!res.ok) return null;
    const data = await res.json().catch(() => null) as { user?: { email?: string; emailVerified?: boolean } } | null;
    const email = data?.user?.email?.toLowerCase();
    if (!email || !data?.user?.emailVerified || !emailAllowed(email)) return null;
    return { email, setCookies: res.headers.getSetCookie() };
  } catch { return null; }
}
