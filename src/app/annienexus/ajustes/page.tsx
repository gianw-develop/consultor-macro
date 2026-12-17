import type { Metadata } from "next";
import { headers } from "next/headers";
import { SettingsView } from "../../../shared/ui/settings-view";
import { sessionUser } from "../../../shared/server/auth";

export const metadata: Metadata = { title: "Ajustes · AWNexus" };
export const dynamic = "force-dynamic";

export default async function Page() {
  // El acceso ya lo comprobó el proxy; aquí solo se lee el correo para mostrarlo.
  const user = await sessionUser(await headers());
  return <SettingsView email={user?.email ?? "—"} />;
}
