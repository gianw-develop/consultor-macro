import type { Metadata } from "next";
import { getHunterReading } from "../../../modules/hunter/sources";
import { CerebroView } from "../../../modules/hunter/ui/cerebro-view";

export const metadata: Metadata = { title: "Cerebro · AWNexus" };
// Se calcula en cada visita con los datos del momento (las fuentes se guardan 15 min).
// En Cloudflare la copia estática no se regeneraba y la página se quedaba días con la lectura vieja.
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export default async function Page() {
  const { reading } = await getHunterReading(20000);
  return <CerebroView r={reading} />;
}
