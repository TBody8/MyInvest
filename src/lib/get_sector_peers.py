"""Fast, lightweight same-industry / same-sector peer ticker lookup via yfinance."""
import json
import sys
import warnings
import yfinance as yf

warnings.simplefilter("ignore")


def get_sector_peers(symbol: str, limit: int = 8) -> dict:
    clean = symbol.strip().upper()
    root = clean.split(".")[0]
    t = yf.Ticker(clean)
    info = t.info or {}
    industry_key = info.get("industryKey")
    sector_key = info.get("sectorKey")
    industry_name = info.get("industry") or None
    sector_name = info.get("sector") or None

    peers: list[dict[str, str]] = []
    seen = {clean, root}

    def collect(table):
        if table is None or table.empty:
            return
        for sym, row in table.iterrows():
            s = str(sym).strip().upper()
            s_root = s.split(".")[0]
            if not s or s in seen or s_root in seen:
                continue
            seen.add(s)
            seen.add(s_root)
            name = str(row.get("name") or s) if hasattr(row, "get") else s
            peers.append({"ticker": s, "name": name})
            if len(peers) >= limit:
                return

    if industry_key:
        try:
            collect(yf.Industry(industry_key).top_companies)
        except Exception:
            pass

    if len(peers) < limit and sector_key:
        try:
            collect(yf.Sector(sector_key).top_companies)
        except Exception:
            pass

    return {
        "ticker": clean,
        "industry": industry_name,
        "sector": sector_name,
        "peers": peers[:limit],
    }


if __name__ == "__main__":
    sym = sys.argv[1] if len(sys.argv) > 1 else "NVDA"
    print(json.dumps(get_sector_peers(sym), ensure_ascii=False))
