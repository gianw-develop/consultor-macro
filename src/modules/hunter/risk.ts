/** Tamaño de posición y riesgo por régimen. Puro: se prueba con node --test. */
export type Regime = "Boom desinflacionario" | "Boom inflacionario" | "Estanflación" | "Recesión deflacionaria";

/** Riesgo máximo por operación (% del capital) y exposición máxima (veces el capital) en cada fase del ciclo. */
export const REGIME_LIMITS: Record<Regime, { risk: number; leverage: number; note: string }> = {
  "Boom desinflacionario": { risk: 2, leverage: 3, note: "La fase de mayor exposición: crecimiento al alza sin inflación." },
  "Boom inflacionario": { risk: 1, leverage: 1.5, note: "Comprado con cuidado y sin apalancamiento agresivo." },
  "Estanflación": { risk: 0.5, leverage: 1, note: "Tomar beneficios y reducir largos." },
  "Recesión deflacionaria": { risk: 0.5, leverage: 1, note: "Liquidez y esperar el suelo." },
};

export type SizeInput = { capital: number; riskPct: number; entry: number; stop: number; target?: number; valuePerPoint: number; side: "long" | "short" };
export type SizeResult = { error: string } | {
  error: ""; distance: number; distancePct: number; riskMoney: number; lots: number; nominal: number; leverage: number;
  rr: number | null; reward: number | null;
};

export function positionSize(i: SizeInput): SizeResult {
  if (![i.capital, i.riskPct, i.entry, i.stop, i.valuePerPoint].every(v => Number.isFinite(v) && v > 0)) return { error: "Completa capital, riesgo, entrada, stop y valor por punto con números positivos." };
  if (i.riskPct > 10) return { error: "El riesgo por operación no puede superar el 10 % del capital." };
  const distance = i.side === "long" ? i.entry - i.stop : i.stop - i.entry;
  if (distance <= 0) return { error: i.side === "long" ? "En una compra, el stop va por debajo de la entrada." : "En una venta, el stop va por encima de la entrada." };
  const riskMoney = i.capital * i.riskPct / 100;
  const lots = Math.floor(riskMoney / (distance * i.valuePerPoint) * 100) / 100;
  const nominal = lots * i.entry * i.valuePerPoint;
  let rr: number | null = null, reward: number | null = null;
  if (i.target && Number.isFinite(i.target) && i.target > 0) {
    const gain = i.side === "long" ? i.target - i.entry : i.entry - i.target;
    if (gain > 0) { rr = gain / distance; reward = gain * i.valuePerPoint * lots; }
  }
  return { error: "", distance, distancePct: distance / i.entry * 100, riskMoney, lots, nominal, leverage: nominal / i.capital, rr, reward };
}

/** Convierte una lista pegada ("QQQ 600 call wall" por línea) con los factores del día. */
export type ConvertedLine = { raw: string; symbol: string | null; price: number | null; label: string; value: number | null; destination: string };
export function convertLines(text: string, factors: Record<string, { factor: number; destination: string }>): ConvertedLine[] {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 60).map(raw => {
    const m = raw.match(/^([A-Za-z]{2,5})\s+(\d+(?:[.,]\d+)?)\s*(.*)$/);
    if (!m) return { raw, symbol: null, price: null, label: "", value: null, destination: "" };
    // "7.700" o "7,700" son ambiguos (¿miles o decimales?): se rechazan, como en el conversor.
    if (/^[1-9]\d{0,2}[.,]\d{3}$/.test(m[2])) return { raw, symbol: m[1].toUpperCase(), price: null, label: m[3] ?? "", value: null, destination: "" };
    const symbol = m[1].toUpperCase(), price = Number(m[2].replace(",", ".")), f = factors[symbol];
    return { raw, symbol, price, label: m[3] ?? "", value: f ? Math.round(price * f.factor * 100) / 100 : null, destination: f?.destination ?? "" };
  });
}

/**
 * Onzas de oro por acción del GLD. Ficha oficial del 17-sep-2026: valor liquidativo 400,52 $ con el oro (LBMA PM)
 * a 4.368,10 $ → 0,091693 oz. Baja con la comisión del fondo (0,40 % al año).
 */
const GLD_OZ = { date: "2026-09-17", oz: 400.52 / 4368.10, fee: 0.004 };
export const gldOunces = (date: string) => GLD_OZ.oz * Math.pow(1 - GLD_OZ.fee, (Date.parse(date) - Date.parse(GLD_OZ.date)) / (365.25 * 864e5));
