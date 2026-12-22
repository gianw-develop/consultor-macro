// Worker de Cloudflare: el de OpenNext (la web) + el entrypoint RPC «Radar» para el Weill Terminal.
// El terminal lo llama con un service binding (env.RADAR.resumen()); no tiene URL pública.
import { WorkerEntrypoint } from "cloudflare:workers";
import handler from "./.open-next/worker.js";

export { DOQueueHandler, DOShardedTagCache, BucketCachePurge } from "./.open-next/worker.js";
export default handler;

export class Radar extends WorkerEntrypoint {
  /** Veredicto, gatillos, capitulación y las tres frases del radar, calculados en el momento. */
  async resumen() {
    const req = new Request("https://consultormacro.com/api/hunter/resumen", { headers: { "x-awn-internal": this.env.INTERNAL_RPC_KEY ?? "" } });
    const res = await handler.fetch(req, this.env, this.ctx);
    if (!res.ok) throw new Error(`radar_${res.status}`);
    return await res.json();
  }
}
