import { NextRequest, NextResponse } from "next/server";
import { applicationOrigin, localPreview } from "./shared/server/auth-config";
import { authorizedSession, requestAuth } from "./shared/server/supabase-request";
import { safePostLoginPath } from "./shared/auth-destination";
import { NEON_PUBLIC_PATHS, neonUser } from "./shared/server/neon-auth";
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (localPreview() && ["127.0.0.1","localhost","[::1]"].includes(request.nextUrl.hostname)) return NextResponse.next();
  // Only UI code, fonts and access routes are public. Private documents are server assets.
  if (path.startsWith("/_next/static/") || path.startsWith("/fonts/") || path.startsWith("/brand/") || path === "/icon.svg" || path === "/acceso" || path === "/auth/callback" || path === "/api/auth/entry" || path === "/api/auth/session" || path === "/api/auth/logout" || path === "/api/hunter/status" || path === "/api/auth-correo" || path === "/manifest.webmanifest" || path.startsWith("/apple-icon") || path.startsWith("/app-icons/") || NEON_PUBLIC_PATHS.includes(path)) return NextResponse.next();
  // Sesión con código por correo (Neon Auth). Si no hay, se comprueba la de Supabase (clave o Face ID).
  const viaCode = await neonUser(request);
  if (viaCode) {
    const response = NextResponse.next();
    for (const c of viaCode.setCookies) response.headers.append("Set-Cookie", c);
    if(/^\/annienexus\/.+\.(gz|bin|png|jpg|webp|json|yaml)$/i.test(path)) response.headers.set("Cache-Control","private, max-age=86400");
    return response;
  }
  const auth=requestAuth(request);
  if (!auth) {
    // Sin Supabase configurado (Cloudflare): se entra solo con el código por correo.
    if (path.startsWith("/api/") || path.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(path)) return NextResponse.json({error:"Se requiere una cuenta autorizada."},{status:401});
    const accessUrl = new URL("/acceso", applicationOrigin(request)); accessUrl.searchParams.set("next", safePostLoginPath(path));
    return NextResponse.redirect(accessUrl);
  }
  try {
    const user=await authorizedSession(auth);
    if (!user) {
      const accessUrl = new URL("/acceso", applicationOrigin(request));
      accessUrl.searchParams.set("next", safePostLoginPath(path));
      const response=path.startsWith("/api/") || path.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(path)
        ? NextResponse.json({error:"Se requiere una cuenta autorizada."},{status:401})
        : NextResponse.redirect(accessUrl);
      return auth.apply(response);
    }
    const response=auth.apply(NextResponse.next({request:auth.input}));
    // Recursos estáticos privados (modelo 3D, imágenes): caché solo en el navegador del usuario autorizado.
    if(/^\/annienexus\/.+\.(gz|bin|png|jpg|webp|json|yaml)$/i.test(path)) response.headers.set("Cache-Control","private, max-age=86400");
    return response;
  } catch { return auth.apply(NextResponse.json({error:"No se pudo verificar el acceso."},{status:503})); }
}
