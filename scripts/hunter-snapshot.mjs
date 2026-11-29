// Descarga las series del Radar Cazador y guarda la copia de respaldo (src/modules/hunter/baseline.json).
// Uso: npm run hunter:snapshot   (compila el módulo con tsconfig.foundation.json antes)
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const { fetchRaw } = require("../.foundation-test-build/modules/hunter/fetch-raw.js");
const { raw, ok, total } = await fetchRaw();
if (ok < total * 0.8) { console.error(`Solo ${ok}/${total} series: no se guarda.`); process.exit(1); }
const trim = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.slice(-320)]));
const out = { ...raw, fred: trim(raw.fred), yahoo: trim(raw.yahoo) };
writeFileSync(new URL("../src/modules/hunter/baseline.json", import.meta.url), JSON.stringify(out));
console.log(`baseline.json: ${ok}/${total} series · ${raw.fetchedAt}`);
