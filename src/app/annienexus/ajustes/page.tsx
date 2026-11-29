import type { Metadata } from "next";
import { headers } from "next/headers";
import { authConfiguration } from "../../../shared/server/auth-config";
import { requestAuth } from "../../../shared/server/supabase-request";
import { SettingsView } from "../../../shared/ui/settings-view";

export const metadata: Metadata = { title: "Ajustes · AWNexus" };
export const dynamic = "force-dynamic";

export default async function Page() {
  const config = authConfiguration();
  const h = await headers();
  // El acceso ya lo comprobó el proxy; aquí solo se lee el correo para mostrarlo.
  const auth = requestAuth(new Request("https://consultormacro.com/annienexus/ajustes", { headers: { cookie: h.get("cookie") ?? "" } }));
  const claims = auth ? await auth.claims().catch(() => null) : null;
  return <SettingsView email={claims?.email ?? "—"} supabaseUrl={config?.url} supabaseKey={config?.key} />;
}
