// Worker de Cloudflare: el de OpenNext (la web) + el entrypoint RPC «Radar» para el Weill Terminal.
// El terminal lo llama con un service binding (env.RADAR.resumen()); no tiene URL pública.
import { WorkerEntrypoint } from "cloudflare:workers";
import handler from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
// Tras el cierre de Nueva York (lunes a viernes), lanza en GitHub la actualización nocturna del radar
// (amplitud y copia de respaldo). Dos horas en UTC para cubrir el horario de verano y el de invierno;
// si el mercado aún no ha cerrado, el propio proceso descarta la sesión en curso.
// Clave: secreto GH_DISPATCH_TOKEN (fine-grained, solo este repositorio, permiso Actions: lectura y escritura).
async function dispatchRadarUpdate(env) {
  const token = env.GH_DISPATCH_TOKEN;
  if (!token) { console.error("[radar] falta el secreto GH_DISPATCH_TOKEN: no se lanza la actualización nocturna"); return; }
  const res = await fetch("https://api.github.com/repos/gianw-develop/consultor-macro/actions/workflows/radar-datos.yml/dispatches", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "consultormacro-radar", "Content-Type": "application/json" },
    body: JSON.stringify({ ref: "main" }),
  });
  if (res.status === 204) console.log("[radar] actualización nocturna lanzada en GitHub");
  else console.error(`[radar] GitHub respondió ${res.status}: ${(await res.text()).slice(0, 200)}`);
}

export default {
  fetch: (request, env, ctx) => handler.fetch(request, env, ctx),
  async scheduled(controller, env, ctx) { ctx.waitUntil(dispatchRadarUpdate(env)); },
};

export class Radar extends WorkerEntrypoint {
  /** Veredicto, gatillos, capitulación y las tres frases del radar, calculados en el momento. */
  async resumen() {
    const req = new Request("https://consultormacro.com/api/hunter/resumen", { headers: { "x-awn-internal": this.env.INTERNAL_RPC_KEY ?? "" } });
    const res = await handler.fetch(req, this.env, this.ctx);
    if (!res.ok) throw new Error(`radar_${res.status}`);
    return await res.json();
  }
}
