import { timingSafeEqual } from "node:crypto";
import { getHunterReading } from "../../../../modules/hunter/sources";

/**
 * Resumen del radar para el Weill Terminal. Solo responde con la clave interna (INTERNAL_RPC_KEY), que únicamente
 * conoce el entrypoint RPC «Radar» del propio worker; para cualquier otro, no existe.
 */
export const dynamic = "force-dynamic";

function allowed(got: string | null) {
  const key = process.env.INTERNAL_RPC_KEY?.trim();
  if (!key || !got) return false;
  const a = Buffer.from(got), b = Buffer.from(key);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!allowed(request.headers.get("x-awn-internal"))) return new Response(null, { status: 404 });
  const { reading: r } = await getHunterReading(8000);
  return Response.json({
    actualizado: r.fetchedAt, cierre: r.asOf, datos: r.feed ?? (r.live ? "live" : "backup"),
    veredicto: r.verdict.label, sub: r.verdict.sub, contra: r.lead.bear.length, favor: r.lead.bull.length,
    fase: { n: r.phase.n, nombre: r.phase.name }, regimen: r.regime.name,
    gatillos: r.watch.map(w => ({ id: w.id, label: w.label, role: w.role, gap: w.gap, unit: w.unit, hit: w.hit, fresh: w.fresh, text: w.text })),
    capitulacion: r.capitulation,
    frases: r.sentences,
    proximaFed: r.lead.fedNext,
  }, { headers: { "Cache-Control": "no-store" } });
}
