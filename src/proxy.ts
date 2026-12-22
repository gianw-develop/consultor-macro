import { NextRequest, NextResponse } from "next/server";
import { applicationOrigin, localPreview } from "./shared/server/auth-config";
import { safePostLoginPath } from "./shared/auth-destination";
import { AUTH_PUBLIC_PATHS, sessionUser } from "./shared/server/auth";
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // www → dominio principal (una sola dirección: cookies y Face ID van atados a consultormacro.com).
  if (request.headers.get("host") === "www.consultormacro.com") return NextResponse.redirect(`https://consultormacro.com${path}${request.nextUrl.search}`, 308);
  if (localPreview() && ["127.0.0.1","localhost","[::1]"].includes(request.nextUrl.hostname)) return NextResponse.next();
  // Only UI code, fonts and access routes are public. Private documents are server assets.
  if (path.startsWith("/_next/static/") || path.startsWith("/fonts/") || path.startsWith("/brand/") || path === "/icon.svg" || path === "/acceso" || path === "/api/auth/logout" || path === "/api/hunter/status" || path === "/api/hunter/resumen" || path === "/manifest.webmanifest" || path.startsWith("/apple-icon") || path.startsWith("/app-icons/") || AUTH_PUBLIC_PATHS.includes(path)) return NextResponse.next();
  try {
    const user = await sessionUser(request.headers);
    if (!user) {
      if (path.startsWith("/api/") || path.startsWith("/_next/") || /\.[a-z0-9]+$/i.test(path)) return NextResponse.json({error:"Se requiere una cuenta autorizada."},{status:401});
      const accessUrl = new URL("/acceso", applicationOrigin(request));
      accessUrl.searchParams.set("next", safePostLoginPath(path));
      return NextResponse.redirect(accessUrl);
    }
    const response = NextResponse.next();
    // Recursos estáticos privados (modelo 3D, imágenes): caché solo en el navegador del usuario autorizado.
    if(/^\/annienexus\/.+\.(gz|bin|png|jpg|webp|json|yaml)$/i.test(path)) response.headers.set("Cache-Control","private, max-age=86400");
    return response;
  } catch { return NextResponse.json({error:"No se pudo verificar el acceso."},{status:503}); }
}
