import { FRED_SERIES, YAHOO_SERIES } from "./fetch-raw";

/** Diagnóstico público: qué fuentes de datos responden desde el servidor (solo códigos HTTP, sin datos privados). */
const UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
async function probe(url: string, headers: Record<string, string> = {}) {
  const t = Date.now();
  try {
    const r = await fetch(url, { headers: { "User-Agent": UA, "Accept-Language": "en", ...headers }, cache: "no-store", signal: AbortSignal.timeout(12_000) });
    const body = await r.text();
    return { status: r.status, ms: Date.now() - t, bytes: body.length, head: body.slice(0, 60).replace(/\s+/g, " ") };
  } catch (e) { return { status: 0, ms: Date.now() - t, error: e instanceof Error ? e.name : "error" }; }
}

export async function runProbes() {
  const y = (h: string, s: string) => `https://${h}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(s)}?range=5d&interval=1d`;
  const today = new Date().toISOString().slice(0, 10);
  const probes = {
    fred: probe("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2&cosd=2026-01-01"),
    oecd: probe("https://sdmx.oecd.org/public/rest/data/OECD.SDD.STES,DSD_STES@DF_CLI/G7.M.LI...AA...H?startPeriod=2026-06&dimensionAtObservation=AllDimensions&format=csvfilewithlabels"),
    yahoo1_XLY: probe(y("query1", "XLY")),
    yahoo2_XLY: probe(y("query2", "XLY")),
    yahoo1_GSPC: probe(y("query1", "^GSPC")),
    stooq_xly: probe("https://stooq.com/q/d/l/?s=xly.us&i=d"),
    nasdaq_XLY: probe(`https://api.nasdaq.com/api/quote/XLY/historical?assetclass=etf&fromdate=2026-10-01&todate=${today}&limit=5`, { Accept: "application/json" }),
    cboe_vix: probe("https://cdn.cboe.com/api/global/us_indices/daily_prices/VIX_History.csv"),
    fred_plain: probe("https://fred.stlouisfed.org/graph/fredgraph.csv?id=DGS2"),
    fred_api: probe(`https://api.stlouisfed.org/fred/series/observations?series_id=DGS2&file_type=json&limit=1${process.env.FRED_API_KEY ? `&api_key=${encodeURIComponent(process.env.FRED_API_KEY.trim())}` : ""}`),
    nasdaq_SPX: probe(`https://api.nasdaq.com/api/quote/SPX/historical?assetclass=index&fromdate=2026-10-01&todate=${today}&limit=5`, { Accept: "application/json" }),
    nasdaq_SOX: probe(`https://api.nasdaq.com/api/quote/SOX/historical?assetclass=index&fromdate=2026-10-01&todate=${today}&limit=5`, { Accept: "application/json" }),
    nasdaq_GC: probe(`https://api.nasdaq.com/api/quote/GC%3ACMX/historical?assetclass=commodities&fromdate=2026-10-01&todate=${today}&limit=5`, { Accept: "application/json" }),
  };
  const out = Object.fromEntries(await Promise.all(Object.entries(probes).map(async ([k, p]) => [k, await p])));
  return { at: new Date().toISOString(), fredKey: process.env.FRED_API_KEY ? `configurada (${process.env.FRED_API_KEY.trim().length} caracteres)` : "no configurada", region: process.env.VERCEL_REGION ?? null, series: { fred: FRED_SERIES.length, yahoo: YAHOO_SERIES.length }, out };
}
