import { NextResponse } from "next/server";
import { runProbes } from "../../../../modules/hunter/probe";

export const dynamic = "force-dynamic";
export const maxDuration = 30;
export const preferredRegion = "iad1";

/** Mismo diagnóstico, ejecutado en el servidor de Washington (EE. UU.). */
export async function GET() { return NextResponse.json(await runProbes(), { headers: { "Cache-Control": "no-store" } }); }
