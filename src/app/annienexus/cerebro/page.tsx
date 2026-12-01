import type { Metadata } from "next";
import { getHunterReading } from "../../../modules/hunter/sources";
import { CerebroView } from "../../../modules/hunter/ui/cerebro-view";

export const metadata: Metadata = { title: "Cerebro · AWNexus" };
// Página ya construida y servida al instante; se regenera sola cada 15 minutos (el acceso lo sigue comprobando el proxy).
export const dynamic = "force-static";
export const revalidate = 900;
export const maxDuration = 45;

export default async function Page() {
  const { reading } = await getHunterReading(20000);
  return <CerebroView r={reading} />;
}
