// Neon Auth → aquí (evento send.otp, firmado) → Resend: el código de acceso llega con el diseño AWNexus.
import { emailAllowed } from "../../../shared/server/auth-config";
import { type Jwks, otpEmail, parseOtpEvent, verifyNeonSignature } from "../../../shared/server/otp-email";

export const dynamic = "force-dynamic";

let jwksCache: { at: number; jwks: Jwks } | null = null;
async function jwks(force = false): Promise<Jwks> {
  if (!force && jwksCache && Date.now() - jwksCache.at < 3_600_000) return jwksCache.jwks;
  const base = (process.env.NEON_AUTH_BASE_URL ?? "").trim().replace(/\/+$/, "");
  const res = await fetch(`${base}/.well-known/jwks.json`, { signal: AbortSignal.timeout(4000), cache: "no-store" });
  if (!res.ok) throw new Error(`JWKS ${res.status}`);
  jwksCache = { at: Date.now(), jwks: await res.json() as Jwks };
  return jwksCache.jwks;
}

export async function POST(req: Request) {
  const raw = await req.text();
  if (raw.length > 20_000) return new Response(null, { status: 413 });
  const sig = { signature: req.headers.get("x-neon-signature"), kid: req.headers.get("x-neon-signature-kid"), timestamp: req.headers.get("x-neon-timestamp") };
  let ok = false;
  try {
    ok = verifyNeonSignature(raw, sig, await jwks());
    if (!ok) ok = verifyNeonSignature(raw, sig, await jwks(true)); // clave nueva de Neon
  } catch (e) { console.error("auth-correo: JWKS", (e as Error).message); return new Response(null, { status: 503 }); }
  if (!ok) return new Response(null, { status: 401 });
  let event;
  try { event = parseOtpEvent(JSON.parse(raw)); } catch { return new Response(null, { status: 400 }); }
  if (!event) return Response.json({ ignored: true });
  if (!emailAllowed(event.email)) return Response.json({ ignored: true }); // solo correos autorizados
  const key = process.env.RESEND_API_KEY?.trim();
  if (!key) { console.error("auth-correo: falta RESEND_API_KEY"); return new Response(null, { status: 503 }); }
  const mail = otpEmail(event);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "Idempotency-Key": `otp-${event.id || event.email + event.code}` },
    body: JSON.stringify({ from: process.env.AUTH_EMAIL_FROM?.trim() || "AWNexus <acceso@mail.consultormacro.com>", to: [event.email], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(6000),
  }).catch(() => null);
  if (!res?.ok) { console.error("auth-correo: Resend", res?.status); return new Response(null, { status: 503 }); }
  return Response.json({ sent: true });
}
