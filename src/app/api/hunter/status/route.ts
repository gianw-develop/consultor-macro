import { NextResponse } from "next/server";
import { runProbes } from "../../../../modules/hunter/probe";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Diagnóstico público: qué fuentes de datos responden desde el servidor (solo códigos HTTP). */
export async function GET() { return NextResponse.json(await runProbes(), { headers: { "Cache-Control": "no-store" } }); }
