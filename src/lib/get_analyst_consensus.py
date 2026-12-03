"""Analyst consensus distribution and historical target price vs. market price."""
from __future__ import annotations

import json
import sys
import warnings
from datetime import datetime, timezone
from pathlib import Path
from statistics import median
import pandas as pd
import yfinance as yf
from fundamental_math import number

warnings.simplefilter("ignore")


def _consensus_label(score: int | None) -> str:
    if score is None:
        return "Sin consenso suficiente"
    if score >= 80:
        return "Consenso muy positivo"
    if score >= 62:
        return "Consenso positivo"
    if score >= 45:
        return "Consenso neutral"
    if score >= 28:
        return "Consenso cauteloso"
    return "Consenso negativo"


def _compute_score(rec_mean: float | None, dist: dict[str, int]) -> int | None:
    if rec_mean is not None and 1.0 <= rec_mean <= 5.0:
        return max(0, min(100, round((5.0 - rec_mean) / 4.0 * 100)))
    total = sum(dist.values())
    if total <= 0:
        return None
    weighted = (
        dist["strongBuy"] * 100
        + dist["buy"] * 75
        + dist["hold"] * 50
        + dist["sell"] * 25
        + dist["strongSell"] * 0
    )
    return round(weighted / total)


def get_analyst_consensus(raw_ticker: str) -> dict:
    ticker = raw_ticker.split("_")[0].strip().upper()
    mapping = json.loads(Path(__file__).with_name("marketSymbols.json").read_text())
    symbol = mapping.get(ticker, ticker)
    now = datetime.now(timezone.utc)
    today_iso = now.strftime("%Y-%m-%d")

    t = yf.Ticker(symbol)
    info = t.info or {}
    current_price = number(info.get("currentPrice") or info.get("regularMarketPrice"))
    target_mean = number(info.get("targetMeanPrice"))
    target_high = number(info.get("targetHighPrice"))
    target_low = number(info.get("targetLowPrice"))
    rec_mean = number(info.get("recommendationMean"))
    analysts_count = info.get("numberOfAnalystOpinions")
    currency = info.get("currency") or "USD"

    # 1. Recommendation distribution (strongBuy, buy, hold, sell, strongSell)
    dist = {"strongBuy": 0, "buy": 0, "hold": 0, "sell": 0, "strongSell": 0}
    try:
        rec_sum = t.recommendations_summary
        if rec_sum is not None and not rec_sum.empty:
            row = rec_sum.iloc[0]
            for key in dist:
                val = number(row.get(key))
                if val is not None and val >= 0:
                    dist[key] = int(round(val))
    except Exception:
        pass

    total_recs = sum(dist.values())
    if analysts_count is None and total_recs > 0:
        analysts_count = total_recs

    consensus_score = _compute_score(rec_mean, dist)
    upside_pct = (
        ((target_mean - current_price) / current_price) * 100
        if current_price is not None and target_mean is not None and current_price > 0
        else None
    )

    # 2. Historical market price series (up to 5Y weekly + last 6M daily)
    price_points: list[tuple[pd.Timestamp, float]] = []
    try:
        hist_5y = t.history(period="5y", interval="1wk", auto_adjust=False)
        if hist_5y is not None and not hist_5y.empty and "Close" in hist_5y.columns:
            for idx, val in hist_5y["Close"].dropna().items():
                dt = pd.Timestamp(idx).tz_localize(None)
                fval = number(val)
                if fval is not None:
                    price_points.append((dt, round(fval, 2)))
    except Exception:
        pass

    # Append latest price if missing
    if current_price is not None and (not price_points or price_points[-1][0].strftime("%Y-%m-%d") != today_iso):
        price_points.append((pd.Timestamp(today_iso), round(current_price, 2)))

    # 3. Reconstruct historical target price series from upgrades_downgrades notes
    # Honest methodology: rolling median of published analyst targets over trailing 180 days,
    # anchored on the latest date with Yahoo's official targetMeanPrice.
    target_events: list[tuple[pd.Timestamp, str, float]] = []
    try:
        ud = t.upgrades_downgrades
        if ud is not None and not ud.empty and "currentPriceTarget" in ud.columns:
            for idx, row in ud.iterrows():
                pt = number(row.get("currentPriceTarget"))
                if pt is None or pt <= 0:
                    continue
                firm = str(row.get("Firm") or "Unknown").strip()
                dt = pd.Timestamp(idx).tz_localize(None)
                target_events.append((dt, firm, pt))
            target_events.sort(key=lambda x: x[0])
    except Exception:
        pass

    series: list[dict] = []
    has_reconstructed_targets = False
    for dt, price in price_points:
        # Latest target per firm within trailing 210 days
        window_start = dt - pd.Timedelta(days=210)
        firm_latest: dict[str, float] = {}
        for ev_dt, firm, pt in target_events:
            if ev_dt > dt:
                break
            if ev_dt >= window_start:
                firm_latest[firm] = pt
        est_target: float | None = None
        if len(firm_latest) >= 2:
            est_target = round(float(median(firm_latest.values())), 2)
            has_reconstructed_targets = True
        series.append({
            "date": dt.strftime("%Y-%m-%d"),
            "price": price,
            "targetPrice": est_target,
        })

    # Anchor final point with official Yahoo targetMeanPrice
    if series and target_mean is not None:
        series[-1]["targetPrice"] = round(target_mean, 2)

    return {
        "ticker": ticker,
        "symbol": symbol,
        "currency": currency,
        "currentPrice": current_price,
        "targetMeanPrice": target_mean,
        "targetHighPrice": target_high,
        "targetLowPrice": target_low,
        "upsidePct": round(upside_pct, 2) if upside_pct is not None else None,
        "numberOfAnalysts": int(analysts_count) if analysts_count is not None else None,
        "consensusScore": consensus_score,
        "consensusLabel": _consensus_label(consensus_score),
        "recommendationKey": (info.get("recommendationKey") or "N/D").upper(),
        "distribution": dist,
        "distributionTotal": total_recs,
        "series": series,
        "targetHistoryMethodology": (
            "Objetivo histórico reconstruido con la mediana móvil de notas de analistas (Yahoo upgrades/downgrades) y anclado hoy al consenso oficial."
            if has_reconstructed_targets
            else "Solo disponible el precio objetivo medio actual; el histórico se irá acumulando en tu base local."
        ),
        "hasHistoricalTargets": has_reconstructed_targets,
        "updatedAt": today_iso,
        "retrievedAt": now.isoformat(),
        "source": "Yahoo Finance / yfinance",
    }


if __name__ == "__main__":
    sym = sys.argv[1] if len(sys.argv) > 1 else "NVDA"
    print(json.dumps(get_analyst_consensus(sym), ensure_ascii=False, allow_nan=False))
