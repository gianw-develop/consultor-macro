/**
 * Login propio de AWNexus en Cloudflare (Better Auth sobre D1):
 * - código de 6 cifras por correo (Resend, plantilla AWNexus), solo a los correos autorizados;
 * - llaves de acceso (Face ID / huella) una vez dentro.
 * Las claves (BETTER_AUTH_SECRET, RESEND_API_KEY) son secretos del Worker; la base de datos es el binding DB.
 */
import "server-only";
import { betterAuth } from "better-auth";
import { emailOTP } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { emailAllowed } from "./auth-config";
import { otpEmail } from "./otp-email";

type Env = { DB?: D1Database; BETTER_AUTH_SECRET?: string; RESEND_API_KEY?: string; AUTH_EMAIL_FROM?: string; APP_ORIGIN?: string };
type D1Database = Parameters<typeof betterAuth>[0]["database"] & object;

const OTP_MINUTES = 10;

function env(): Env {
  try { return { ...process.env, ...(getCloudflareContext().env as Env) } as Env; } catch { return process.env as Env; }
}

/** Origen público de la web (APP_ORIGIN): fija las cookies, los orígenes de confianza y el dominio de las llaves de acceso. */
export function appOrigin(): string { return (env().APP_ORIGIN ?? "https://consultormacro.com").replace(/\/+$/, ""); }

async function sendCode(email: string, code: string) {
  const e = env();
  const key = e.RESEND_API_KEY?.trim();
  if (!key) throw new Error("Falta RESEND_API_KEY");
  const mail = otpEmail({ code, minutes: OTP_MINUTES }, appOrigin());
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: e.AUTH_EMAIL_FROM?.trim() || "AWNexus <acceso@mail.consultormacro.com>", to: [email], subject: mail.subject, html: mail.html, text: mail.text }),
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}`);
}

function create() {
  const e = env(), origin = appOrigin();
  if (!e.DB || !e.BETTER_AUTH_SECRET) return null;
  return betterAuth({
    appName: "AWNexus",
    baseURL: origin,
    basePath: "/api/auth",
    secret: e.BETTER_AUTH_SECRET,
    database: e.DB as D1Database,
    trustedOrigins: [origin],
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 5 * 60 } },
    advanced: { cookiePrefix: "awn", useSecureCookies: origin.startsWith("https://") },
    rateLimit: { enabled: true, storage: "database", window: 60, max: 30,
      customRules: { "/email-otp/send-verification-otp": { window: 300, max: 5 }, "/sign-in/email-otp": { window: 300, max: 10 } } },
    // Solo los correos autorizados pueden tener cuenta.
    databaseHooks: { user: { create: { before: async user => emailAllowed(user.email) ? { data: user } : false } } },
    plugins: [
      emailOTP({
        otpLength: 6, expiresIn: OTP_MINUTES * 60, allowedAttempts: 5,
        // Correo no autorizado: no se envía nada (y la respuesta es la misma).
        async sendVerificationOTP({ email, otp }) { if (emailAllowed(email)) await sendCode(email.trim().toLowerCase(), otp); },
      }),
      passkey({ rpID: new URL(origin).hostname, rpName: "AWNexus", origin }),
    ],
  });
}

let cached: { key: string; auth: NonNullable<ReturnType<typeof create>> } | null = null;
/** Instancia de Better Auth (una por isolate y origen); null si faltan la base de datos o el secreto. */
export function getAuth() {
  const key = appOrigin();
  if (cached?.key === key) return cached.auth;
  const auth = create();
  if (auth) cached = { key, auth };
  return auth;
}

/** Usuario de la sesión (correo verificado y autorizado), o null. */
export async function sessionUser(headers: Headers): Promise<{ id: string; email: string; expiresAt: Date } | null> {
  const auth = getAuth();
  if (!auth) return null;
  try {
    const s = await auth.api.getSession({ headers });
    const email = s?.user?.email?.toLowerCase();
    if (!s || !email || !s.user.emailVerified || !emailAllowed(email)) return null;
    return { id: s.user.id, email, expiresAt: new Date(s.session.expiresAt) };
  } catch { return null; }
}

/** Rutas de /api/auth que se exponen; el resto devuelve 404. */
export const AUTH_ROUTES = {
  POST: ["email-otp/send-verification-otp", "sign-in/email-otp", "sign-out", "passkey/verify-registration", "passkey/verify-authentication", "passkey/delete-passkey"],
  GET: ["get-session", "passkey/generate-register-options", "passkey/generate-authenticate-options", "passkey/list-user-passkeys"],
} as const;
/** Rutas públicas (sin sesión): pedir y comprobar el código, y entrar con Face ID. */
export const AUTH_PUBLIC_PATHS = ["email-otp/send-verification-otp", "sign-in/email-otp", "get-session", "passkey/generate-authenticate-options", "passkey/verify-authentication"].map(p => `/api/auth/${p}`);
