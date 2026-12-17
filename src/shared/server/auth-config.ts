export function localPreview() { return process.env.ANNIENEXUS_LOCAL_PREVIEW === "1" && !process.env.VERCEL; }
// Correos autorizados (variable ANNIENEXUS_ALLOWED_EMAILS): los únicos que reciben código y pueden tener cuenta.
export function emailAllowed(email: string | undefined) { const emails = (process.env.ANNIENEXUS_ALLOWED_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean); return !!email && emails.includes(email.toLowerCase()); }
/** Orígenes públicos de la web (APP_ORIGIN, separados por comas; el primero es el principal). */
export function appOrigins(): string[] { return (process.env.APP_ORIGIN ?? "https://consultormacro.com").split(",").map(o => o.trim().replace(/\/+$/, "")).filter(Boolean); }
/** Origen que corresponde a un host (consultormacro.com o la dirección de prueba); si no es ninguno, el principal. */
export function originForHost(host: string | null | undefined): string { const list = appOrigins(); return list.find(o => host && new URL(o).host === host) ?? list[0]; }
export function applicationOrigin(request: Request) {
  const url=new URL(request.url),host=request.headers.get("host");
  if (host && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(host) && ["localhost","127.0.0.1","[::1]"].includes(url.hostname)) { url.host=host; return url.origin; }
  return originForHost(host ?? url.host);
}
export function sameOrigin(request: Request) { return request.headers.get("origin") === applicationOrigin(request); }
