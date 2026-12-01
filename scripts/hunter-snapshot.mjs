// Descarga las series del Radar Cazador y actualiza la copia (src/modules/hunter/baseline.json).
// La ejecuta cada día el proceso de GitHub (.github/workflows/radar-datos.yml); a mano: npm run hunter:snapshot
// Lo que no llegue se conserva de la copia anterior. Sin los datos de la Fed no se guarda nada.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { fetchRaw, mergeRaw, FRED_SERIES, YAHOO_SERIES } = require("../.foundation-test-build/modules/hunter/fetch-raw.js");
const file = new URL("../src/modules/hunter/baseline.json", import.meta.url);
const old = JSON.parse(readFileSync(file, "utf8"));
const r = await fetchRaw(new Date(), old);
console.log(`FRED ${r.fredOk}/${FRED_SERIES.length} · Yahoo ${r.yahooOk} · alternativas ${r.altOk} · OCDE ${r.cliOk ? "sí" : "no"} · ${r.via.join(", ")}`);
if (r.fredOk < FRED_SERIES.length * 0.8) { console.error("Faltan datos de la Fed: no se guarda."); process.exit(1); }
const merged = mergeRaw(r.raw, old);
// Solo las series que usa el radar (las retiradas salen de la copia), con los últimos 320 datos.
const trim = (o, keep) => Object.fromEntries(Object.entries(o).filter(([k]) => keep.includes(k)).map(([k, v]) => [k, v.slice(-320)]));
writeFileSync(file, JSON.stringify({ ...merged, fred: trim(merged.fred, FRED_SERIES), yahoo: trim(merged.yahoo, YAHOO_SERIES) }));
console.log(`baseline.json actualizado · ${merged.fetchedAt}`);
