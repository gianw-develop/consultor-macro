import type { Metadata } from "next";
import { after } from "next/server";
import { getHunterReading } from "../../../modules/hunter/sources";
import { CerebroView } from "../../../modules/hunter/ui/cerebro-view";

export const metadata: Metadata = { title: "Cerebro · AWNexus" };
export const dynamic = "force-dynamic";
export const maxDuration = 30;

export default async function Page() {
  const { reading, pending } = await getHunterReading();
  if (pending) after(() => pending);
  return <CerebroView r={reading} />;
}
