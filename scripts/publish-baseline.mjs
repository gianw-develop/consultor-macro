// Copia la copia de respaldo del radar a un archivo estático privado (/annienexus/datos/…), para que no vaya
// dentro del código del worker (Cloudflare limita su tiempo de arranque). El proxy exige sesión en /annienexus/*.
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public/annienexus/datos", { recursive: true });
copyFileSync("src/modules/hunter/baseline.json", "public/annienexus/datos/radar-respaldo.json");
console.log("radar-respaldo.json listo");
