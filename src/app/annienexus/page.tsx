import type { Metadata } from "next";
import { after } from "next/server";
import { getHunterReading } from "../../modules/hunter/sources";
import { RadarView } from "../../modules/hunter/ui/radar-view";

export const metadata: Metadata = { title: "Radar Cazador · AWNexus" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export default async function Page() {
  const { reading, pending } = await getHunterReading();
  // Si las fuentes tardan, la página sale con la copia de respaldo y la descarga termina en segundo plano.
  if (pending) after(() => pending);
  return <RadarView r={reading} />;
}
