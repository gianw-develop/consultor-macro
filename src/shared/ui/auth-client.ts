"use client";
// Cliente del login propio (Better Auth): solo se usa para Face ID / llaves de acceso.
import { createAuthClient } from "better-auth/client";
import { passkeyClient } from "@better-auth/passkey/client";
export const authClient = createAuthClient({ basePath: "/api/auth", plugins: [passkeyClient()] });
export const cancelled = (m?: string) => /cancel|abort|NotAllowed|timed out/i.test(m ?? "");
