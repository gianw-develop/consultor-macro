import type { Metadata } from "next";
import { getHunterReading } from "../../modules/hunter/sources";
import { RadarView } from "../../modules/hunter/ui/radar-view";

export const metadata: Metadata = { title: "Radar Cazador · AWNexus" };
// Se calcula en cada visita con los datos del momento (las fuentes se guardan 15 min).
// En Cloudflare la copia estática no se regeneraba y la página se quedaba días con la lectura vieja.
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export default async function Page() {
  const { reading } = await getHunterReading(20000);
  return <RadarView r={reading} />;
}
