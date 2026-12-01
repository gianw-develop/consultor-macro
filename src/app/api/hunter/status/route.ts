import { NextResponse } from "next/server";
import { FRED_SERIES, YAHOO_SERIES } from "../../../../modules/hunter/fetch-raw";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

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

export async function GET() {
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
  };
  const out = Object.fromEntries(await Promise.all(Object.entries(probes).map(async ([k, p]) => [k, await p])));
  return NextResponse.json({ at: new Date().toISOString(), region: process.env.VERCEL_REGION ?? null, series: { fred: FRED_SERIES.length, yahoo: YAHOO_SERIES.length }, out }, { headers: { "Cache-Control": "no-store" } });
}
