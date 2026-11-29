import { PRODUCT_AREAS } from "./navigation";
// Páginas privadas que siguen existiendo aunque ya no estén en el menú.
const OTHER_PAGES = ["/radar", "/annienexus/formacion", "/annienexus/regimen", "/annienexus/ajustes"];
/** Only known private pages may be a post-login destination; never external URLs. */
export function safePostLoginPath(value: unknown): string {
  return typeof value === "string" && (PRODUCT_AREAS.some(area => area.href === value) || OTHER_PAGES.includes(value)) ? value : "/annienexus";
}
