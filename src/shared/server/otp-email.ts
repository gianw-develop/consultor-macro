/**
 * Correo del código de acceso con el diseño AWNexus (igual que weill-works).
 * Neon Auth nos avisa con el evento «send.otp», firmado con Ed25519, y nosotros lo enviamos con Resend.
 */
import { createPublicKey, verify } from "node:crypto";

const MAX_AGE_MS = 5 * 60 * 1000;
export type Jwk = { kid: string; kty: string; crv: string; x: string };
export type Jwks = { keys: Jwk[] };
export type NeonSignature = { signature: string | null; kid: string | null; timestamp: string | null };
export type OtpEvent = { id: string; email: string; code: string; type: string; minutes: number };

/** Firma de Neon: X-Neon-Signature = «cabecera..firma» (JWS separado) sobre cabecera.base64url(timestamp.base64url(cuerpo)). */
export function verifyNeonSignature(rawBody: string, { signature, kid, timestamp }: NeonSignature, jwks: Jwks | undefined, now = Date.now()): boolean {
  if (typeof signature !== "string" || typeof kid !== "string" || !/^\d{10,16}$/.test(String(timestamp ?? ""))) return false;
  if (Math.abs(now - Number(timestamp)) > MAX_AGE_MS) return false;
  const parts = signature.split(".");
  if (parts.length !== 3 || parts[1] !== "" || !parts[0] || !parts[2]) return false;
  const jwk = jwks?.keys?.find(k => k.kid === kid);
  if (!jwk || jwk.kty !== "OKP" || jwk.crv !== "Ed25519") return false;
  const payloadB64 = Buffer.from(rawBody, "utf8").toString("base64url");
  const signedPayload = Buffer.from(`${timestamp}.${payloadB64}`, "utf8").toString("base64url");
  try {
    const { kty, crv, x } = jwk;
    return verify(null, Buffer.from(`${parts[0]}.${signedPayload}`), createPublicKey({ key: { kty, crv, x }, format: "jwk" }), Buffer.from(parts[2], "base64url"));
  } catch { return false; }
}

type RawEvent = { event_id?: unknown; event_type?: unknown; timestamp?: unknown; user?: { email?: unknown }; event_data?: { otp_code?: unknown; otp_type?: unknown; expires_at?: unknown; delivery_preference?: unknown } };

/** Evento «send.otp» → datos del correo; null si es otro evento; error si viene incompleto. */
export function parseOtpEvent(body: RawEvent | null | undefined): OtpEvent | null {
  if (body?.event_type !== "send.otp") return null;
  const d = body.event_data ?? {}, email = body.user?.email;
  if (!/^\d{4,8}$/.test(String(d.otp_code ?? "")) || typeof email !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Evento incompleto.");
  if (d.delivery_preference && d.delivery_preference !== "email") return null;
  const expires = Date.parse(String(d.expires_at ?? ""));
  const sent = Date.parse(String(body.timestamp ?? "")) || Date.now();
  return { id: String(body.event_id ?? ""), email: email.trim().toLowerCase(), code: String(d.otp_code), type: String(d.otp_type ?? "sign-in"),
    minutes: Number.isFinite(expires) ? Math.max(1, Math.round((expires - sent) / 60000)) : 0 };
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
const MONO = "'IBM Plex Mono',Menlo,Consolas,monospace", SANS = "'Helvetica Neue',Arial,sans-serif";

/** Correo AWNexus: fondo oscuro, franja ámbar «AWNEXUS TERMINAL», código grande. */
export function otpEmail({ code, minutes }: Pick<OtpEvent, "code" | "minutes">, origin = "https://consultormacro.com") {
  const spaced = code.length === 6 ? `${code.slice(0, 3)} ${code.slice(3)}` : code;
  const caduca = minutes ? `Caduca en ${minutes} minutos y solo sirve una vez.` : "Caduca en unos minutos y solo sirve una vez.";
  const subject = `${spaced} es tu código de acceso · AWNexus`;
  const text = [`Tu código de acceso a AWNexus: ${spaced}`, "", caduca, "Si no lo has pedido tú, ignora este correo: nadie puede entrar sin el código.", "", "AWNexus · consultormacro.com"].join("\n");
  const html = `<!doctype html>
<html lang="es" style="background:#07090b;"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark light"><meta name="supported-color-schemes" content="dark light"><title>Código de acceso AWNexus</title></head>
<body bgcolor="#07090b" style="margin:0;padding:0;background:#07090b;min-height:100vh;">
<table role="presentation" width="100%" height="100%" bgcolor="#07090b" cellpadding="0" cellspacing="0" style="background:#07090b;min-height:100vh;"><tr><td align="center" valign="top" style="padding:44px 16px 56px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:460px;background:#101418;border:1px solid #2a3640;border-radius:14px;overflow:hidden;">
    <tr><td style="background:#ffad33;padding:14px 24px;font:600 12px/1.2 ${MONO};letter-spacing:3px;color:#07090b;">AWNEXUS TERMINAL</td></tr>
    <tr><td align="center" style="padding:44px 28px 14px;"><img src="${esc(origin)}/app-icons/icon-192.png" width="72" height="72" alt="AWNexus" style="display:block;border:0;border-radius:16px;"></td></tr>
    <tr><td align="center" style="padding:16px 28px 0;font:500 22px/1.3 ${SANS};color:#f0f2f4;">Tu código de acceso</td></tr>
    <tr><td align="center" style="padding:12px 28px 0;font:15px/1.6 ${SANS};color:#a3b2be;">Escríbelo en la pantalla de acceso de AWNexus.</td></tr>
    <tr><td align="center" style="padding:36px 24px 28px;">
      <table role="presentation" width="78%" cellpadding="0" cellspacing="0" style="max-width:300px;"><tr>
        <td align="center" style="background:#07090b;border:2px solid #ffad33;border-radius:12px;padding:26px 8px 26px 20px;font:700 44px/1 ${MONO};letter-spacing:12px;color:#ffad33;">${esc(code)}</td>
      </tr></table>
    </td></tr>
    <tr><td align="center" style="padding:0 28px 40px;font:14px/1.6 ${SANS};color:#a3b2be;">${esc(caduca)}</td></tr>
    <tr><td style="border-top:1px solid #2a3640;padding:20px 24px 22px;font:11px/1.8 ${MONO};color:#7d8b96;">■ CONEXIÓN CIFRADA<br>Si no lo has pedido tú, ignora este correo.<br>Nunca te pediremos este código.</td></tr>
  </table>
  <p style="margin:28px 0 0;font:12px/1.6 ${SANS};color:#5b6862;">AWNexus · <a href="${esc(origin)}" style="color:#5b6862;">consultormacro.com</a></p>
</td></tr></table>
</body></html>`;
  return { subject, text, html };
}
