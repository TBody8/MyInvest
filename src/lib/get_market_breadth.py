"""Market Breadth (S&P 100 sample) + Risk-On / Risk-Off Ratio Engine via yfinance."""
from __future__ import annotations

import json
import math
import sys
import warnings
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf

warnings.simplefilter("ignore")

# Representative ~85 liquid S&P 100 constituents spanning all 11 GICS sectors
BREADTH_UNIVERSE = [
    # Technology
    "AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "ADBE", "AMD", "CSCO", "ACN", "IBM", "INTU", "QCOM", "TXN", "NOW",
    # Communication Services
    "GOOGL", "META", "NFLX", "DIS", "CMCSA", "TMUS", "VZ", "T",
    # Consumer Discretionary
    "AMZN", "TSLA", "HD", "MCD", "NKE", "LOW", "SBUX", "BKNG", "TJX", "GM", "F",
    # Consumer Staples
    "WMT", "PG", "COST", "KO", "PEP", "PM", "MDLZ", "MO", "CL", "TGT",
    # Financials
    "BRK-B", "JPM", "V", "MA", "BAC", "WFC", "GS", "MS", "BLK", "C", "SCHW", "AXP", "PYPL",
    # Healthcare
    "LLY", "UNH", "JNJ", "ABBV", "MRK", "TMO", "ABT", "DHR", "PFE", "AMGN", "BMY", "GILD", "CVS",
    # Industrials
    "GE", "CAT", "UNP", "HON", "RTX", "UPS", "BA", "LMT", "DE", "MMM", "FDX",
    # Energy
    "XOM", "CVX", "COP", "SLB",
    # Utilities / Materials / Real Estate
    "NEE", "DUK", "SO", "LIN", "FCX", "AMT", "SPG",
]

RATIO_ETFS = ["^GSPC", "SPY", "RSP", "HYG", "IEF", "IWM", "XLY", "XLP"]

RATIO_DEFS = [
    {
        "id": "rsp_spy",
        "label": "RSP / SPY",
        "title": "Amplitud Equal Weight",
        "subtitle": "S&P 500 equitativo vs. mega-caps",
        "num": "RSP",
        "den": "SPY",
    },
    {
        "id": "hyg_ief",
        "label": "HYG / IEF",
        "title": "Apetito de Crédito",
        "subtitle": "High Yield vs. Bonos del Tesoro",
        "num": "HYG",
        "den": "IEF",
    },
    {
        "id": "iwm_spy",
        "label": "IWM / SPY",
        "title": "Small Caps vs. S&P",
        "subtitle": "Russell 2000 frente a grandes",
        "num": "IWM",
        "den": "SPY",
    },
    {
        "id": "xly_xlp",
        "label": "XLY / XLP",
        "title": "Cíclico vs. Defensivo",
        "subtitle": "Consumo discrecional vs. básico",
        "num": "XLY",
        "den": "XLP",
    },
]


def _num(v) -> float | None:
    try:
        f = float(v)
        return f if math.isfinite(f) else None
    except (TypeError, ValueError):
        return None


def compute_market_breadth() -> dict:
    all_tickers = list(dict.fromkeys(BREADTH_UNIVERSE + RATIO_ETFS))
    raw = yf.download(
        all_tickers,
        period="2y",
        interval="1d",
        auto_adjust=True,
        progress=False,
        threads=True,
        group_by="column",
    )
    if raw is None or raw.empty:
        return {"error": "No se pudieron descargar datos de amplitud de mercado"}

    closes = raw["Close"] if isinstance(raw.columns, pd.MultiIndex) else raw
    closes = closes.dropna(how="all")
    if closes.empty or len(closes) < 60:
        return {"error": "Histórico insuficiente para calcular amplitud"}

    # Clean timezone if present
    if closes.index.tz is not None:
        closes.index = closes.index.tz_localize(None)

    # 1. Breadth calculations on available universe stocks
    u_cols = [c for c in BREADTH_UNIVERSE if c in closes.columns and closes[c].dropna().shape[0] >= 60]
    u_df = closes[u_cols].ffill(limit=3)
    sample_size = len(u_cols)
    if sample_size < 25:
        return {"error": "Muestra de valores insuficiente para amplitud"}

    sma50 = u_df.rolling(50, min_periods=40).mean()
    sma200 = u_df.rolling(200, min_periods=160).mean()

    above50_series = (u_df > sma50).sum(axis=1) / u_df.notna().sum(axis=1).replace(0, pd.NA) * 100.0
    above200_series = (u_df > sma200).sum(axis=1) / u_df.notna().sum(axis=1).replace(0, pd.NA) * 100.0

    # Daily advances / declines
    daily_diff = u_df.diff()
    adv = (daily_diff > 0).sum(axis=1)
    dec = (daily_diff < 0).sum(axis=1)
    net_ad = adv - dec
    total_active = (adv + dec).replace(0, pd.NA)

    # Ratio-Adjusted Net Advances (RANA) -> Classic McClellan Oscillator scale (-100 to +100)
    rana = (1000.0 * net_ad / total_active).fillna(0.0)
    ema19 = rana.ewm(span=19, adjust=False).mean()
    ema39 = rana.ewm(span=39, adjust=False).mean()
    mcclellan_series = ema19 - ema39

    # 52-week highs / lows on latest trading day (within 1% of 252-day rolling high/low)
    roll_high = u_df.rolling(252, min_periods=180).max()
    roll_low = u_df.rolling(252, min_periods=180).min()
    latest_close = u_df.iloc[-1]
    new_highs_52w = int((latest_close >= roll_high.iloc[-1] * 0.99).sum())
    new_lows_52w = int((latest_close <= roll_low.iloc[-1] * 1.01).sum())

    # Cumulative A/D line over last 252 trading days (rebased to 0 at start of 1Y window)
    window_df = closes.iloc[-252:]
    win_idx = window_df.index
    ad_cum = net_ad.loc[win_idx].cumsum()
    ad_cum = ad_cum - ad_cum.iloc[0]

    sp500 = closes["^GSPC"].reindex(win_idx).ffill() if "^GSPC" in closes.columns else closes["SPY"].reindex(win_idx).ffill()

    breadth_series = []
    for dt in win_idx:
        sp_val = _num(sp500.loc[dt]) if dt in sp500.index else None
        ad_val = _num(ad_cum.loc[dt])
        mc_val = _num(mcclellan_series.loc[dt])
        a50_val = _num(above50_series.loc[dt])
        a200_val = _num(above200_series.loc[dt])
        if sp_val is None:
            continue
        breadth_series.append({
            "date": dt.strftime("%Y-%m-%d"),
            "sp500": round(sp_val, 2),
            "adLine": round(ad_val, 1) if ad_val is not None else None,
            "mcclellan": round(mc_val, 1) if mc_val is not None else None,
            "pctAbove50": round(a50_val, 1) if a50_val is not None else None,
            "pctAbove200": round(a200_val, 1) if a200_val is not None else None,
        })

    latest_pct50 = _num(above50_series.iloc[-1])
    latest_pct200 = _num(above200_series.iloc[-1])
    latest_mc = _num(mcclellan_series.iloc[-1])
    latest_adv = int(adv.iloc[-1])
    latest_dec = int(dec.iloc[-1])

    # 2. Risk-On / Risk-Off Ratios
    ratios_out = []
    risk_on_count = 0
    for rdef in RATIO_DEFS:
        n_sym, d_sym = rdef["num"], rdef["den"]
        if n_sym not in closes.columns or d_sym not in closes.columns:
            continue
        pair = (closes[n_sym] / closes[d_sym]).dropna()
        if len(pair) < 65:
            continue
        pair_sma50 = pair.rolling(50, min_periods=40).mean()
        cur = _num(pair.iloc[-1])
        cur_sma50 = _num(pair_sma50.iloc[-1])
        chg20 = _num((pair.iloc[-1] / pair.iloc[-21] - 1.0) * 100.0) if len(pair) >= 21 else None
        chg60 = _num((pair.iloc[-1] / pair.iloc[-61] - 1.0) * 100.0) if len(pair) >= 61 else None
        is_risk_on = bool(cur is not None and cur_sma50 is not None and cur >= cur_sma50)
        if is_risk_on:
            risk_on_count += 1

        pair_win = pair.reindex(win_idx).dropna()
        sma_win = pair_sma50.reindex(pair_win.index)
        r_series = []
        for dt in pair_win.index:
            rv = _num(pair_win.loc[dt])
            sv = _num(sma_win.loc[dt])
            if rv is None:
                continue
            r_series.append({
                "date": dt.strftime("%Y-%m-%d"),
                "ratio": round(rv, 4),
                "sma50": round(sv, 4) if sv is not None else None,
            })

        ratios_out.append({
            "id": rdef["id"],
            "label": rdef["label"],
            "title": rdef["title"],
            "subtitle": rdef["subtitle"],
            "latest": round(cur, 4) if cur is not None else None,
            "change20dPct": round(chg20, 2) if chg20 is not None else None,
            "change60dPct": round(chg60, 2) if chg60 is not None else None,
            "status": "risk_on" if is_risk_on else "risk_off",
            "series": r_series,
        })

    # 3. Transparent Market Health Diagnosis (based on real breadth + risk ratios)
    sp_chg20 = _num((sp500.iloc[-1] / sp500.iloc[-21] - 1.0) * 100.0) if len(sp500) >= 21 else 0.0
    rsp_spy = next((r for r in ratios_out if r["id"] == "rsp_spy"), None)
    rsp_weak = bool(rsp_spy and rsp_spy["status"] == "risk_off")

    if latest_mc is not None and latest_mc <= -45 and (latest_pct50 is not None and latest_pct50 <= 30):
        diag = {
            "code": "oversold",
            "label": "Sobreventa extrema",
            "tone": "sky",
            "summary": "Amplitud muy castigada con McClellan en zona de sobreventa; suele preceder rebotes técnicos si el crédito acompaña.",
        }
    elif (latest_pct50 or 0) >= 58 and (latest_pct200 or 0) >= 58 and risk_on_count >= 2:
        diag = {
            "code": "healthy",
            "label": "Fondo sano",
            "tone": "emerald",
            "summary": "Participación amplia por encima de medias clave y confirmación en ratios de apetito por el riesgo.",
        }
    elif (sp_chg20 or 0) > 1.0 and ((latest_pct50 or 100) < 50 or rsp_weak):
        diag = {
            "code": "narrow",
            "label": "Rally estrecho",
            "tone": "amber",
            "summary": "El índice avanza apoyado en pocos valores grandes mientras la amplitud interna o RSP/SPY muestran menor acompañamiento.",
        }
    elif (latest_pct50 or 100) < 42 and risk_on_count <= 1:
        diag = {
            "code": "caution",
            "label": "Cautela · Risk-Off",
            "tone": "rose",
            "summary": "Debilidad generalizada bajo media de 50 sesiones y sesgo defensivo en crédito y sectores.",
        }
    else:
        diag = {
            "code": "neutral",
            "label": "Consolidación mixta",
            "tone": "zinc",
            "summary": "Señales divididas entre amplitud interna y rotación defensiva; conviene vigilar si mejora la participación.",
        }

    return {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "sampleSize": sample_size,
        "diagnosis": diag,
        "breadth": {
            "pctAboveSma50": round(latest_pct50, 1) if latest_pct50 is not None else None,
            "pctAboveSma200": round(latest_pct200, 1) if latest_pct200 is not None else None,
            "newHighs52w": new_highs_52w,
            "newLows52w": new_lows_52w,
            "mcclellan": round(latest_mc, 1) if latest_mc is not None else None,
            "advancers": latest_adv,
            "decliners": latest_dec,
            "series": breadth_series,
        },
        "risk": {
            "riskOnCount": risk_on_count,
            "totalRatios": len(ratios_out),
            "ratios": ratios_out,
        },
    }


if __name__ == "__main__":
    print(json.dumps(compute_market_breadth(), ensure_ascii=False, allow_nan=False))
