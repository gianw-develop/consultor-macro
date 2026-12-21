import type { Metadata } from "next";
import { getCalculatorRefs, getHunterReading } from "../../../modules/hunter/sources";
import { CalculatorView } from "../../../modules/hunter/ui/calculator-view";
import type { Regime } from "../../../modules/hunter/risk";

export const metadata: Metadata = { title: "Calculadora · AWNexus" };
// Se calcula en cada visita con los datos del momento (las fuentes se guardan 15 min).
// En Cloudflare la copia estática no se regeneraba y la página se quedaba días con la lectura vieja.
export const dynamic = "force-dynamic";
export const maxDuration = 45;

export default async function Page() {
  const [{ reading }, refs] = await Promise.all([getHunterReading(20000), getCalculatorRefs(20000)]);
  const { SPY: _spy, ...conv } = refs; void _spy;
  return <CalculatorView refs={{ SPX: null, ...conv }} regime={reading.regime.name as Regime} verdict={reading.verdict.label + (reading.verdict.sub ? ` · ${reading.verdict.sub.toLowerCase()}` : "")} bearish={reading.verdict.tone === "bear"} />;
}
