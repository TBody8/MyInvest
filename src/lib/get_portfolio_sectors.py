"""Batch lookup of equity sectors and ETF look-through sector weightings via yfinance."""
from __future__ import annotations

import json
import sys
import warnings
from concurrent.futures import ThreadPoolExecutor
import yfinance as yf

warnings.simplefilter("ignore")

# Normalize yfinance sector names / funds_data keys into canonical GICS keys
SECTOR_KEY_MAP = {
    "technology": "technology",
    "information technology": "technology",
    "financial services": "financial_services",
    "financial_services": "financial_services",
    "financials": "financial_services",
    "communication services": "communication_services",
    "communication_services": "communication_services",
    "consumer cyclical": "consumer_cyclical",
    "consumer_cyclical": "consumer_cyclical",
    "consumer discretionary": "consumer_cyclical",
    "healthcare": "healthcare",
    "health care": "healthcare",
    "consumer defensive": "consumer_defensive",
    "consumer_defensive": "consumer_defensive",
    "consumer staples": "consumer_defensive",
    "industrials": "industrials",
    "energy": "energy",
    "basic materials": "basic_materials",
    "basic_materials": "basic_materials",
    "materials": "basic_materials",
    "utilities": "utilities",
    "real estate": "realestate",
    "realestate": "realestate",
}


def _canonical_sector(raw: str | None) -> str | None:
    if not raw:
        return None
    key = str(raw).strip().lower()
    return SECTOR_KEY_MAP.get(key)


def _fetch_one(symbol: str) -> dict:
    clean = symbol.strip().upper()
    try:
        t = yf.Ticker(clean)
        info = t.info or {}
        qtype = (info.get("quoteType") or "").upper()
        is_etf = qtype in ("ETF", "MUTUALFUND")

        # Try ETF look-through sector weightings
        sector_weights: dict[str, float] | None = None
        if is_etf:
            try:
                raw_sw = t.funds_data.sector_weightings
                if isinstance(raw_sw, dict) and raw_sw:
                    cleaned: dict[str, float] = {}
                    for k, v in raw_sw.items():
                        canon = _canonical_sector(k)
                        if not canon:
                            continue
                        try:
                            fv = float(v)
                        except (TypeError, ValueError):
                            continue
                        if fv > 0:
                            cleaned[canon] = cleaned.get(canon, 0.0) + fv
                    total = sum(cleaned.values())
                    if total > 0.05:
                        # Normalize slightly if Yahoo sums to ~0.998 or ~1.002 (keep as fractions summing to 1.0)
                        sector_weights = {
                            k: round(v / total, 4) for k, v in cleaned.items()
                        }
            except Exception:
                sector_weights = None

        equity_sector = None if is_etf else _canonical_sector(info.get("sector"))
        return {
            "symbol": clean,
            "isEtf": is_etf,
            "sector": equity_sector,
            "sectorWeights": sector_weights,
        }
    except Exception:
        return {
            "symbol": clean,
            "isEtf": False,
            "sector": None,
            "sectorWeights": None,
        }


def main():
    symbols = [s.strip().upper() for s in sys.argv[1:] if s.strip()]
    if not symbols:
        print("{}")
        return
    with ThreadPoolExecutor(max_workers=min(6, len(symbols))) as pool:
        results = list(pool.map(_fetch_one, symbols))
    out = {item["symbol"]: item for item in results}
    print(json.dumps(out, ensure_ascii=False))


if __name__ == "__main__":
    main()
