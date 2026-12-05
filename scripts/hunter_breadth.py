#!/usr/bin/env python3
"""Amplitud del Radar Cazador ("la cuerda") sobre los componentes del S&P 500 y del Dow.

Escribe src/modules/hunter/breadth.json. Fuentes: Yahoo Finance (precios) y la lista pública de
componentes del S&P 500. La lista del Dow se comprueba contra el índice oficial (divisor constante).
Uso: python3 scripts/hunter_breadth.py   (requiere pandas)
"""
import io, json, os, sys, time, urllib.request, urllib.parse
import concurrent.futures as cf
import pandas as pd

H = {"User-Agent": "Mozilla/5.0"}
OUT = os.path.join(os.path.dirname(__file__), "..", "src", "modules", "hunter", "breadth.json")
M7 = ["AAPL", "MSFT", "NVDA", "AMZN", "GOOGL", "META", "TSLA"]
# Dow 30 desde el 29-jun-2026 (entra Alphabet, sale Verizon). Se verifica abajo contra ^DJI.
DOW = ["AAPL", "AMGN", "AMZN", "AXP", "BA", "CAT", "CRM", "CSCO", "CVX", "DIS", "GS", "HD", "HON", "IBM", "JNJ", "JPM", "KO", "MCD", "MMM", "MRK", "MSFT", "NKE", "NVDA", "PG", "SHW", "TRV", "UNH", "V", "WMT", "GOOGL"]


def yahoo(sym, rng="2y"):
    for k in range(5):
        try:
            u = f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(sym)}?range={rng}&interval=1d"
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=30))["chart"]["result"][0]
            s = pd.Series(r["indicators"]["quote"][0]["close"], index=pd.to_datetime(r["timestamp"], unit="s").normalize())
            return sym, s[~s.index.duplicated()].astype(float)
        except Exception:
            time.sleep(2 * (k + 1))  # Yahoo limita a veces las peticiones (429)
    return sym, None


# Segunda clase de acciones de la misma empresa: su tamaño se cuenta una sola vez, en la clase principal.
SECOND_CLASS = {"GOOG", "FOX", "NWS"}


def shares_outstanding(syms):
    """Acciones en circulación por empresa: informes anuales (10-K) del dataset público; si falta, Yahoo."""
    out = {}
    try:
        fin = pd.read_csv(io.StringIO(urllib.request.urlopen(urllib.request.Request(
            "https://raw.githubusercontent.com/datasets/s-and-p-500-companies-financials/main/data/constituents-financials.csv", headers=H), timeout=30).read().decode()))
        for _, r in fin.iterrows():
            v = pd.to_numeric(r.get("Diluted Shares"), errors="coerce")
            if v and v > 0:
                out[str(r["Symbol"]).replace(".", "-")] = float(v)
    except Exception as e:
        print(f"AVISO: sin dataset de acciones ({e})", file=sys.stderr)

    def yahoo_shares(sym):
        try:
            u = f"https://query1.finance.yahoo.com/ws/fundamentals-timeseries/v1/finance/timeseries/{urllib.parse.quote(sym)}?type=quarterlyBasicAverageShares&period1=1600000000&period2=2000000000"
            r = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=20))["timeseries"]["result"][0]
            vals = [x["reportedValue"]["raw"] for x in r.get("quarterlyBasicAverageShares", []) if x]
            return sym, float(vals[-1]) if vals else None
        except Exception:
            return sym, None
    missing = [s for s in syms if s not in out]
    with cf.ThreadPoolExecutor(6) as ex:
        for s, v in ex.map(yahoo_shares, missing):
            if v:
                out[s] = v
    return out


def main():
    cons = pd.read_csv(io.StringIO(urllib.request.urlopen(urllib.request.Request(
        "https://raw.githubusercontent.com/datasets/s-and-p-500-companies/main/data/constituents.csv", headers=H), timeout=30).read().decode()))
    syms = sorted(set([s.replace(".", "-") for s in cons["Symbol"]] + DOW + ["^GSPC", "^DJI", "QQQ", "QQEW", "SPY", "RSP"]))
    with cf.ThreadPoolExecutor(6) as ex:
        data = {s: v for s, v in ex.map(yahoo, syms) if v is not None}
    px = pd.DataFrame(data).sort_index().ffill(limit=3)
    # Solo sesiones cerradas: con el mercado abierto, la vela de hoy está a medias.
    ny = pd.Timestamp.now(tz="America/New_York")
    if px.index[-1].date() == ny.date() and ny.hour * 60 + ny.minute < 16 * 60 + 15:
        px = px.iloc[:-1]
    sp_cols = [s.replace(".", "-") for s in cons["Symbol"] if s.replace(".", "-") in px.columns]
    sp = px[sp_cols]
    faltan = [s for s in DOW + ["^GSPC", "^DJI", "QQQ", "QQEW", "SPY", "RSP"] if s not in px.columns]
    if len(sp_cols) < 480 or faltan:
        sys.exit(f"Datos incompletos ({len(sp_cols)} del S&P; faltan {faltan[:5]}): no se guarda.")
    spx = px["^GSPC"].dropna()
    peak = spx.tail(252).idxmax()
    last = px.index[-1]
    since = lambda s: (px[s].iloc[-1] / px[s].loc[:peak].iloc[-1] - 1) * 100
    pk = (sp.iloc[-1] / sp.loc[:peak].iloc[-1] - 1) * 100
    rest = [c for c in sp_cols if c not in M7 + ["GOOG"]]

    # Dow: verificar la lista (el cociente índice/suma de precios debe ser constante)
    dsum = px[DOW].sum(axis=1)
    k = (px["^DJI"] / dsum).loc["2026-06-29":].dropna()
    if k.std() / k.mean() > 1e-3:
        print("AVISO: la lista del Dow no reproduce el índice; revisar cambios de composición", file=sys.stderr)
    kk = float(k.iloc[-1])
    dpeak = px["^DJI"].dropna().tail(252).idxmax()
    contrib = ((px[DOW].iloc[-1] - px[DOW].loc[:dpeak].iloc[-1]) * kk).sort_values()

    sma = sp.rolling(50).mean(); valid = sma.notna() & sp.notna()
    pct = (((sp > sma) & valid).sum(axis=1) / valid.sum(axis=1).where(valid.sum(axis=1) > 400) * 100).dropna()
    hi = (sp >= sp.rolling(252, min_periods=200).max()).sum(axis=1)
    lo = (sp <= sp.rolling(252, min_periods=200).min()).sum(axis=1)
    # Por semana: empresas distintas que tocan su máximo (o mínimo) de 52 semanas al menos un día de esa semana.
    hib = sp >= sp.rolling(252, min_periods=200).max(); lob = sp <= sp.rolling(252, min_periods=200).min()
    wk = pd.DataFrame({"h": hib.resample("W-FRI").max().sum(axis=1), "l": lob.resample("W-FRI").max().sum(axis=1)}).tail(16)
    recent = pct.tail(63)

    # Quién rompe su máximo o su mínimo de 1 año en la última semana (5 sesiones), con su cambio en esas 5 sesiones.
    hi52 = sp.rolling(252, min_periods=200).max(); lo52 = sp.rolling(252, min_periods=200).min()
    w5 = sp.tail(5)
    brk_hi = [c for c in sp_cols if (w5[c] >= hi52[c].tail(5) * 0.9999).any()]
    brk_lo = [c for c in sp_cols if (w5[c] <= lo52[c].tail(5) * 1.0001).any()]
    ch5 = (sp.iloc[-1] / sp.iloc[-6] - 1) * 100
    who = lambda cs, asc: [[c, round(float(ch5[c]), 1), c in DOW] for c in sorted(cs, key=lambda c: ch5[c], reverse=not asc)]  # se reordena por peso más abajo

    # Impulso de amplitud (M11, M19): de una zona deprimida (≤22 %) a ≥90 % en ≤100 días.
    imp, lastlow = [], None
    for d, v in pct.items():
        if v <= 22:
            lastlow = d
        if v >= 90 and lastlow is not None and (d - lastlow).days <= 100:
            imp.append([lastlow.strftime("%Y-%m-%d"), d.strftime("%Y-%m-%d")]); lastlow = None
    # Línea acumulada de nuevos máximos − mínimos con su media de 50 (CUM High Low de la M20).
    full = sp.rolling(252, min_periods=200).max().notna().sum(axis=1) > 400
    nhnl = (hi - lo).where(full).dropna()
    cum = nhnl.cumsum(); cma = cum.rolling(50).mean()
    side = (cum > cma).where(cma.notna()).dropna().astype(int)
    flips = side.diff().fillna(0) != 0
    cum_since = side.index[flips][-1] if flips.any() else side.index[0]

    # ── Ponderado por tamaño (capitalización = precio × acciones) ──────────────
    shares = shares_outstanding(sp_cols)
    wcols = [c for c in sp_cols if c in shares and c not in SECOND_CLASS]
    cap = sp[wcols].mul(pd.Series({c: shares[c] for c in wcols}), axis=1)
    capw = cap.iloc[-1] / cap.iloc[-1].sum() * 100            # peso hoy, en % del índice
    spx_peak = float(spx.loc[peak]); spx_last = float(spx.iloc[-1])

    def push(start):
        """Puntos del S&P que aporta cada empresa desde `start` (peso al inicio × su variación)."""
        c0 = cap.loc[:start].iloc[-1]
        w0 = c0 / c0.sum()
        r = sp[wcols].iloc[-1] / sp[wcols].loc[:start].iloc[-1] - 1
        pts = (w0 * r * float(spx.loc[:start].iloc[-1])).dropna().sort_values()
        move = float(spx_last - float(spx.loc[:start].iloc[-1]))
        row = lambda c: [c, round(float(pts[c])), round(float(capw.get(c, 0)), 2), round(float(r[c] * 100), 1)]
        return {"from": pd.Timestamp(spx.loc[:start].index[-1]).strftime("%Y-%m-%d"), "move": round(move),
                "down": [row(c) for c in pts.index[:6] if pts[c] < 0], "up": [row(c) for c in pts.index[::-1][:6] if pts[c] > 0]}

    month_start = sp.index[-22] if len(sp) > 22 else sp.index[0]
    sma50 = sp[wcols].rolling(50).mean().iloc[-1]
    below = [c for c in wcols if sp[c].iloc[-1] < sma50[c]]
    hi52w = sp[wcols].rolling(252, min_periods=200).max().iloc[-1]; lo52w = sp[wcols].rolling(252, min_periods=200).min().iloc[-1]
    top10 = capw.sort_values(ascending=False).index[:10]
    weighted = {
        "since": push(peak), "month": push(month_start),
        "belowN": round(len(below) / len(wcols) * 100, 1), "belowW": round(float(capw[below].sum()), 1),
        "belowTop": [[c, round(float(capw[c]), 2), round(float((sp[c].iloc[-1] / sma50[c] - 1) * 100), 1)] for c in capw[below].sort_values(ascending=False).index[:8]],
        "highsW": round(float(capw[[c for c in brk_hi if c in capw.index]].sum()), 1),
        "lowsW": round(float(capw[[c for c in brk_lo if c in capw.index]].sum()), 1),
        "top": [[c, round(float(capw[c]), 2), round(float((sp[c].iloc[-1] / hi52w[c] - 1) * 100), 1), bool(sp[c].iloc[-1] < sma50[c]),
                 round(float((sp[c].iloc[-1] / lo52w[c] - 1) * 100), 1), round(float((sp[c].iloc[-1] / sp[c].loc[:peak].iloc[-1] - 1) * 100), 1)] for c in top10],
        "covered": len(wcols),
    }

    out = {
        "asOf": last.strftime("%Y-%m-%d"), "peak": peak.strftime("%Y-%m-%d"),
        "m7": round(float(pk[M7].mean()), 2), "rest": round(float(pk[rest].mean()), 2),
        "spx": round(float(since("^GSPC")), 2), "ew": round(float(since("RSP")), 2),
        "qqq": round(float(since("QQQ")), 2), "qqew": round(float(since("QQEW")), 2),
        "m7detail": [[s, round(float(pk[s]), 1)] for s in M7],
        "dow": {"peak": dpeak.strftime("%Y-%m-%d"), "points": round(float(contrib.sum())),
                "top": [[s, round(float(v))] for s, v in list(contrib.head(3).items()) + list(contrib.tail(2).items())],
                "median": round(float(((px[DOW].iloc[-1] / px[DOW].loc[:dpeak].iloc[-1] - 1) * 100).median()), 1)},
        "pct50": round(float(pct.iloc[-1]), 1), "pct50Min": round(float(recent.min()), 1), "pct50MinDate": recent.idxmin().strftime("%Y-%m-%d"),
        "pct50Weekly": [round(float(v), 1) for v in pct.resample("W-FRI").last().tail(52)],
        "newhl": {"d": [i.strftime("%Y-%m-%d") for i in wk.index], "h": [int(v) for v in wk.h], "l": [int(v) for v in wk.l]},
        "pct50Daily": {"d": [i.strftime("%Y-%m-%d") for i in pct.tail(130).index], "v": [round(float(v), 1) for v in pct.tail(130)]},
        "impulses": imp[-5:],
        "breaks": {k: sorted([x + [round(float(capw.get(x[0], 0)), 2)] for x in who(v, k == "lows")], key=lambda x: -x[3]) for k, v in (("highs", brk_hi), ("lows", brk_lo))},
        "weighted": weighted,
        "cum": {"above": bool(side.iloc[-1]), "since": cum_since.strftime("%Y-%m-%d"), "d": [i.strftime("%Y-%m-%d") for i in cum.tail(130).index],
                "line": [round(float(v)) for v in cum.tail(130)], "ma": [round(float(v)) for v in cma.tail(130)]},
    }
    json.dump(out, open(OUT, "w"))
    print(json.dumps({k: out[k] for k in ["asOf", "peak", "m7", "rest", "pct50"]}))


if __name__ == "__main__":
    main()
