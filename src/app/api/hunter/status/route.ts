import { NextResponse } from "next/server";
import { runProbes } from "../../../../modules/hunter/probe";
import { getFeedStatus } from "../../../../modules/hunter/sources";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Diagnóstico público: qué fuentes de datos responden desde el servidor (solo códigos HTTP). */
export async function GET() {
  const [radar, probes] = await Promise.all([getFeedStatus(), runProbes()]);
  return NextResponse.json({ radar, ...probes }, { headers: { "Cache-Control": "no-store" } });
}
