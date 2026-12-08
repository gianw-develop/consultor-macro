import type { Metadata } from "next";
import { headers } from "next/headers";
import { authConfiguration } from "../../../shared/server/auth-config";
import { requestAuth } from "../../../shared/server/supabase-request";
import { SettingsView } from "../../../shared/ui/settings-view";
import { neonUser } from "../../../shared/server/neon-auth";
import { NextRequest } from "next/server";

export const metadata: Metadata = { title: "Ajustes · AWNexus" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const config = authConfiguration();
  const h = await headers();
  // El acceso ya lo comprobó el proxy; aquí solo se lee el correo para mostrarlo.
  const auth = requestAuth(new Request("https://consultormacro.com/annienexus/ajustes", { headers: { cookie: h.get("cookie") ?? "" } }));
  const claims = auth ? await auth.claims().catch(() => null) : null;
  const viaCode = claims?.email ? null : await neonUser(new NextRequest("https://consultormacro.com/annienexus/ajustes", { headers: { cookie: h.get("cookie") ?? "" } }));
  return <SettingsView email={claims?.email ?? viaCode?.email ?? "—"} via={claims?.email ? "clave" : "codigo"} supabaseUrl={config?.url} supabaseKey={config?.key} />;
}
