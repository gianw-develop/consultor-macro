import "server-only";
import type { MacroSnapshot } from "./macro-data";
import latest from "../../../data/macro/latest.json";
// La foto macro va dentro del código (se actualiza con cada publicación), sin leer el disco: así funciona igual en Cloudflare.
export async function loadMacroSnapshot(): Promise<MacroSnapshot | null> {
  const snapshot = latest as unknown as MacroSnapshot;
  if (snapshot?.version !== 1 || !Number.isFinite(Date.parse(snapshot.capturedAt))) return null;
  return snapshot;
}
