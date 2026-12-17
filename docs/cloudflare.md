# consultormacro.com en Cloudflare

Migración desde Vercel (en curso). La web de prueba vive en https://awnexus.giancarlosweill.workers.dev.

## Publicación
- Workers Builds: el worker `awnexus` está conectado a este repositorio.
- Rama de producción: `cloudflare-migracion` (cada push compila y publica). Otras ramas generan previews `*-awnexus.giancarlosweill.workers.dev`.
- Build: `npx opennextjs-cloudflare build` · Deploy: `npx opennextjs-cloudflare deploy` · `NODE_VERSION=22`.

## Recursos (wrangler.jsonc)
- KV `NEXT_INC_CACHE_KV` (awnexus-cache): caché del radar (ISR / unstable_cache).
- KV `PRIVADO` (awnexus-privado): mentorías publicadas, claves `learning/<archivo>`. No están en el repositorio.
- Secreto `NEON_AUTH_COOKIE_SECRET` (puesto con la API, no en el código).

## Pendiente
- Paso 2: login propio en D1 (Better Auth, código por correo vía Resend y passkeys) y apuntes desde Supabase.
- Paso 3: precios en vivo desde el conector del Weill Terminal (bajo demanda, caché 15 min, Yahoo de respaldo).
- Paso 4: nameservers de consultormacro.com a Cloudflare, en fin de semana, fuera de 09:15–22:15 (España); `app` se queda apuntando a Vercel en «DNS only» hasta que se mueva el terminal.
