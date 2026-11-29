import type { Metadata } from "next";
import { after } from "next/server";
import { getCalculatorRefs, getHunterReading } from "../../../modules/hunter/sources";
import { CalculatorView } from "../../../modules/hunter/ui/calculator-view";
import type { Regime } from "../../../modules/hunter/risk";

export const metadata: Metadata = { title: "Calculadora · AWNexus" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export default async function Page() {
  const [{ reading, pending }, refs] = await Promise.all([getHunterReading(), getCalculatorRefs()]);
  if (pending) after(() => pending);
  const { SPY: _spy, ...conv } = refs; void _spy;
  return <CalculatorView refs={{ SPX: null, ...conv }} regime={reading.regime.name as Regime} verdict={reading.verdict.label + (reading.verdict.sub ? ` · ${reading.verdict.sub.toLowerCase()}` : "")} bearish={reading.verdict.tone === "bear"} />;
}
