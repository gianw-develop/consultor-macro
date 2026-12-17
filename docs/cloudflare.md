# consultormacro.com en Cloudflare

Desde el 17-dic-2026 consultormacro.com y www se sirven desde el worker `awnexus` (Custom Domains). La dirección .workers.dev está desactivada.

## Publicación
- Workers Builds: el worker `awnexus` está conectado a este repositorio.
- Rama de producción: `main` (cada push compila y publica, incluidas las actualizaciones nocturnas de datos del radar).
- Build: `npx opennextjs-cloudflare build` · Deploy: `npx opennextjs-cloudflare deploy` · `NODE_VERSION=22`.

## Recursos (wrangler.jsonc)
- KV `NEXT_INC_CACHE_KV` (awnexus-cache): caché del radar (ISR / unstable_cache).
- KV `PRIVADO` (awnexus-privado): mentorías publicadas, claves `learning/<archivo>`. No están en el repositorio.
- D1 `DB` (awnexus-db): login (Better Auth) y apuntes. Esquema en migrations/.
- Secretos (no están en el código): `BETTER_AUTH_SECRET`, `RESEND_API_KEY` (solo envío, dominio mail.consultormacro.com), `FRED_API_KEY`.

## Pendiente
- Precios en vivo desde el conector del Weill Terminal (bajo demanda, caché 15 min, Yahoo de respaldo).
- Copiar los apuntes antiguos de Supabase y después dar de baja Vercel, Supabase y Neon.
