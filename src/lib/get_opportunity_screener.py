"""
Opportunity Radar Screener v2 (Short/Medium-Term Quantitative Setups)
100% free via yfinance batch download over ~150 liquid US leaders + SPY benchmark
plus any extra portfolio/watchlist tickers passed via CLI.

Quant filters (Minervini / O'Neil inspired):
- Stage 2 trend alignment: price > SMA50 > SMA200 and rising SMA200 (20d slope > 0)
- Directional ADX (+DI vs -DI) so bearish trends are penalized, not rewarded
- Breakout: green day + close in upper 45% of daily range (IBS >= 0.55) + intraday 52w high
- Pullback: rejects sharp breakdown days (change1d <= -2.5%), rewards volume contraction
- 3-month Relative Strength vs SPY (rs3mPct)
- Sector mapping for diversification (max 1 Telegram alert/sector/day)
"""
import concurrent.futures
import json
import math
import sys
import warnings
from datetime import datetime, timezone
import numpy as np
import pandas as pd
import yfinance as yf

warnings.simplefilter("ignore")

SECTOR_GROUPS = {
    "Tecnología": [
        "AAPL", "MSFT", "NVDA", "AVGO", "ORCL", "CRM", "ADBE", "CSCO", "ACN", "IBM",
        "INTU", "QCOM", "TXN", "AMD", "AMAT", "LRCX", "KLAC", "MU", "ADI", "SNPS",
        "CDNS", "PANW", "CRWD", "FTNT", "PLTR", "APP", "NOW", "ANET", "MRVL", "ARM",
        "ASML", "TSM", "DELL", "SHOP", "SNOW", "DDOG", "NET",
    ],
    "Comunicación": [
        "GOOGL", "META", "NFLX", "DIS", "TMUS", "VZ", "T", "CMCSA", "SPOT", "TTD",
    ],
    "Consumo cíclico": [
        "AMZN", "TSLA", "HD", "MCD", "BKNG", "LOW", "TJX", "NKE", "SBUX", "ABNB",
        "CMG", "ORLY", "AZO", "MAR", "RCL", "MELI", "DASH", "LULU", "GM", "F",
    ],
    "Consumo básico": [
        "WMT", "COST", "PG", "KO", "PEP", "PM", "MO", "MDLZ", "CL", "TGT", "MNST",
    ],
    "Financiero": [
        "BRK-B", "JPM", "V", "MA", "BAC", "WFC", "GS", "MS", "SPGI", "BLK",
        "AXP", "C", "SCHW", "CB", "PGR", "ICE", "CME", "KKR", "COIN", "HOOD",
    ],
    "Salud": [
        "LLY", "UNH", "JNJ", "ABBV", "MRK", "TMO", "ABT", "DHR", "PFE", "AMGN",
        "ISRG", "SYK", "BSX", "VRTX", "REGN", "GILD", "BMY", "CVS", "HCA",
    ],
    "Industria": [
        "GE", "CAT", "RTX", "UNP", "HON", "ETN", "BA", "LMT", "DE", "UPS",
        "ADP", "GD", "NOC", "GEV", "URI", "PWR", "WM",
    ],
    "Energía y Materiales": [
        "XOM", "CVX", "COP", "SLB", "EOG", "NEE", "SO", "CEG", "VST", "LIN",
        "SHW", "FCX", "NEM", "AMT", "PLD", "EQIX",
    ],
}

SECTOR_MAP = {sym: sec for sec, syms in SECTOR_GROUPS.items() for sym in syms}
UNIVERSE = list(SECTOR_MAP.keys())


def _safe_float(val, digits=2):
    try:
        f = float(val)
        if math.isnan(f) or math.isinf(f):
            return None
        return round(f, digits)
    except Exception:
        return None


def _compute_rsi14(close: pd.Series) -> float | None:
    if len(close) < 20:
        return None
    delta = close.diff()
    gain = delta.clip(lower=0.0)
    loss = -delta.clip(upper=0.0)
    avg_gain = gain.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    avg_loss = loss.ewm(alpha=1.0 / 14.0, min_periods=14, adjust=False).mean()
    last_loss = float(avg_loss.iloc[-1])
    last_gain = float(avg_gain.iloc[-1])
    if math.isnan(last_gain) or math.isnan(last_loss):
        return None
    if last_loss == 0:
        return 100.0
    rs = last_gain / last_loss
    return round(100.0 - (100.0 / (1.0 + rs)), 1)


def _compute_atr_adx(high: pd.Series, low: pd.Series, close: pd.Series, period: int = 14):
    if len(close) < period * 2 + 2:
        return None, None, None, None
    prev_close = close.shift(1)
    tr = pd.concat(
        [
            high - low,
            (high - prev_close).abs(),
            (low - prev_close).abs(),
        ],
        axis=1,
    ).max(axis=1)
    atr = tr.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    last_atr = _safe_float(atr.iloc[-1], 2)

    up_move = high.diff()
    down_move = -low.diff()
    plus_dm = up_move.where((up_move > down_move) & (up_move > 0), 0.0)
    minus_dm = down_move.where((down_move > up_move) & (down_move > 0), 0.0)

    denom = atr.replace(0, np.nan)
    plus_di = 100.0 * (plus_dm.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean() / denom)
    minus_di = 100.0 * (minus_dm.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean() / denom)
    dx = 100.0 * ((plus_di - minus_di).abs() / (plus_di + minus_di).replace(0, np.nan))
    adx = dx.ewm(alpha=1.0 / period, min_periods=period, adjust=False).mean()
    return (
        last_atr,
        _safe_float(adx.iloc[-1], 1),
        _safe_float(plus_di.iloc[-1], 1),
        _safe_float(minus_di.iloc[-1], 1),
    )


def _fetch_earnings_date(symbol: str):
    now_date = datetime.now(timezone.utc).date()
    try:
        t = yf.Ticker(symbol)
        cal = t.calendar
        candidates = []
        if isinstance(cal, dict):
            raw = cal.get("Earnings Date") or []
            if not isinstance(raw, (list, tuple)):
                raw = [raw]
            for item in raw:
                d = item.date() if hasattr(item, "date") else item
                if hasattr(d, "isoformat") and (d - now_date).days >= -1:
                    candidates.append(d)
        if candidates:
            chosen = min(candidates)
            days = (chosen - now_date).days
            return symbol, chosen.isoformat(), days
    except Exception:
        pass
    return symbol, None, None


def run_screener(extra_tickers=None):
    extra_clean = []
    seen = set()
    for raw in (extra_tickers or []):
        sym = str(raw).strip().upper().replace("_", "-")
        if sym and 1 <= len(sym) <= 10 and sym not in seen:
            seen.add(sym)
            extra_clean.append(sym)
    extra_set = set(extra_clean)

    all_tickers = []
    seen_all = set()
    for sym in ["SPY"] + list(UNIVERSE) + extra_clean:
        if sym not in seen_all:
            seen_all.add(sym)
            all_tickers.append(sym)

    df = yf.download(
        all_tickers,
        period="1y",
        interval="1d",
        auto_adjust=True,
        group_by="ticker",
        threads=True,
        progress=False,
    )

    if df is None or df.empty:
        return {"error": "No se pudieron descargar precios diarios"}

    multi = isinstance(df.columns, pd.MultiIndex)

    # Benchmark SPY 3M return + latest NYSE trading date
    spy_ret_63d = None
    last_bar_date = None
    try:
        spy_sub = df["SPY"] if multi else df
        spy_close = spy_sub["Close"].dropna()
        if len(spy_close) >= 2:
            last_bar_date = spy_close.index[-1].strftime("%Y-%m-%d")
        if len(spy_close) >= 64 and float(spy_close.iloc[-64]) > 0:
            spy_ret_63d = ((float(spy_close.iloc[-1]) / float(spy_close.iloc[-64])) - 1.0) * 100.0
    except Exception:
        pass

    rows = []
    valid_count = 0

    for sym in all_tickers:
        if sym == "SPY":
            continue
        try:
            sub = df[sym] if multi else df
            if sub is None or sub.empty or "Close" not in sub.columns:
                continue
            close = sub["Close"].dropna()
            if len(close) < 60:
                continue
            valid_count += 1

            price = float(close.iloc[-1])
            prev_close = float(close.iloc[-2]) if len(close) >= 2 else price
            change_1d = ((price / prev_close) - 1.0) * 100.0 if prev_close > 0 else 0.0

            sma50_series = close.rolling(50).mean()
            sma200_series = close.rolling(200).mean()
            sma50 = float(sma50_series.iloc[-1]) if len(close) >= 50 and not math.isnan(sma50_series.iloc[-1]) else None
            sma200 = float(sma200_series.iloc[-1]) if len(close) >= 200 and not math.isnan(sma200_series.iloc[-1]) else None
            sma200_rising = (
                sma200 is not None
                and len(sma200_series.dropna()) >= 21
                and float(sma200_series.iloc[-1]) > float(sma200_series.iloc[-21])
            )

            rsi14 = _compute_rsi14(close)

            # Intraday High.max() for true overhead 52w high
            high_series = sub["High"].dropna() if "High" in sub.columns else close
            low_series = sub["Low"].dropna() if "Low" in sub.columns else close
            high52w = float(high_series.max()) if len(high_series) > 0 else float(close.max())
            pct_from_high = ((price / high52w) - 1.0) * 100.0 if high52w > 0 else None

            # Internal Bar Strength (IBS): where price closed in today's High-Low range (0..1)
            ibs = 0.5
            if len(high_series) > 0 and len(low_series) > 0:
                last_h = float(high_series.iloc[-1])
                last_l = float(low_series.iloc[-1])
                if last_h > last_l:
                    ibs = (price - last_l) / (last_h - last_l)

            dist_sma50 = ((price / sma50) - 1.0) * 100.0 if sma50 and sma50 > 0 else None
            dist_sma200 = ((price / sma200) - 1.0) * 100.0 if sma200 and sma200 > 0 else None

            # 3-month Relative Strength vs SPY
            rs_3m_pct = None
            if spy_ret_63d is not None and len(close) >= 64 and float(close.iloc[-64]) > 0:
                stock_ret_63d = ((price / float(close.iloc[-64])) - 1.0) * 100.0
                rs_3m_pct = _safe_float(stock_ret_63d - spy_ret_63d, 1)

            avg_vol = None
            rel_vol = None
            dollar_vol = None
            if "Volume" in sub.columns:
                vol = sub["Volume"].dropna()
                vol20 = vol.tail(20)
                if len(vol20) > 0:
                    mean_v = float(vol20.mean())
                    avg_vol = int(round(mean_v))
                    dollar_vol = mean_v * price
                    if mean_v > 0:
                        rel_vol = _safe_float(float(vol.iloc[-1]) / mean_v, 2)

            atr14 = None
            atr_pct = None
            adx14 = None
            plus_di = None
            minus_di = None
            if "High" in sub.columns and "Low" in sub.columns:
                ohlc = sub[["High", "Low", "Close"]].dropna()
                if len(ohlc) >= 30:
                    atr14, adx14, plus_di, minus_di = _compute_atr_adx(ohlc["High"], ohlc["Low"], ohlc["Close"], 14)
                    if atr14 is not None and price > 0:
                        atr_pct = _safe_float((atr14 / price) * 100.0, 2)

            # Liquidity gate for extra tickers outside UNIVERSE
            is_liquid = (
                sym in SECTOR_MAP
                or (avg_vol is not None and avg_vol >= 200_000)
                or (dollar_vol is not None and dollar_vol >= 5_000_000)
            )

            # Stage 2 structural alignment (Minervini-inspired)
            stage2_ok = (
                is_liquid
                and sma50 is not None
                and sma200 is not None
                and price > sma200
                and sma50 > sma200
                and sma200_rising
            )

            # Pullback: Stage 2 + near SMA50 + healthy RSI + NOT a sharp red breakdown candle
            is_pullback = (
                stage2_ok
                and dist_sma50 is not None
                and -2.0 <= dist_sma50 <= 3.0
                and rsi14 is not None
                and 35.0 <= rsi14 <= 58.0
                and change_1d > -2.5
                and (change_1d >= -0.8 or ibs >= 0.40)
            )

            # Breakout: Stage 2 + above SMA50 + near intraday 52w high + GREEN accumulation close
            is_breakout = (
                stage2_ok
                and price > sma50
                and pct_from_high is not None
                and -5.0 <= pct_from_high <= 0.0
                and rsi14 is not None
                and rsi14 <= 75.0
                and change_1d > 0.0
                and ibs >= 0.55
            )

            # Directional ADX & Relative Strength adjustments
            adx_bonus = 0.0
            if adx14 is not None and plus_di is not None and minus_di is not None:
                if adx14 >= 20.0 and plus_di > minus_di:
                    adx_bonus = 8.0
                elif adx14 >= 20.0 and minus_di > plus_di:
                    adx_bonus = -8.0
                elif adx14 < 14.0:
                    adx_bonus = -4.0

            rs_bonus = 0.0
            if rs_3m_pct is not None:
                if rs_3m_pct >= 5.0:
                    rs_bonus = 8.0
                elif rs_3m_pct > 0.0:
                    rs_bonus = 4.0
                elif rs_3m_pct <= -5.0:
                    rs_bonus = -8.0

            ext_penalty = -8.0 if (dist_sma200 is not None and dist_sma200 > 45.0) else 0.0

            setup = "none"
            score = 0.0
            if is_pullback and (not is_breakout or (dist_sma50 <= 2.2 and rsi14 <= 55.0)):
                setup = "pullback"
                prox_score = max(0.0, 38.0 - abs(dist_sma50) * 12.0)
                rsi_score = max(0.0, 28.0 - abs(rsi14 - 46.0) * 1.8)
                trend_score = min(14.0, max(0.0, (dist_sma200 or 0.0) * 0.9))
                # Pullbacks prefer quiet volume contraction (sellers exhausted)
                vol_adj = 5.0 if (rel_vol is not None and rel_vol <= 1.0) else (-5.0 if (rel_vol is not None and rel_vol >= 1.5 and change_1d < 0) else 0.0)
                score = round(max(0.0, min(100.0, prox_score + rsi_score + trend_score + adx_bonus + rs_bonus + vol_adj + ext_penalty)), 1)
            elif is_breakout:
                setup = "breakout"
                prox_high = max(0.0, 40.0 - abs(pct_from_high) * 7.5)
                rsi_score = max(0.0, 24.0 - abs(rsi14 - 62.0) * 1.3)
                trend_score = min(14.0, max(0.0, (dist_sma200 or 0.0) * 0.8))
                # Breakouts require/reward green institutional accumulation volume
                vol_bonus = 10.0 if (rel_vol is not None and rel_vol >= 1.3) else (4.0 if (rel_vol is not None and rel_vol >= 1.1) else 0.0)
                score = round(max(0.0, min(100.0, prox_high + rsi_score + trend_score + adx_bonus + rs_bonus + vol_bonus + ext_penalty)), 1)

            if setup == "none" and sym not in extra_set:
                continue

            spark = [round(float(v), 2) for v in close.tail(28).tolist()]

            rows.append({
                "ticker": sym,
                "sector": SECTOR_MAP.get(sym, "Otros"),
                "price": _safe_float(price, 2),
                "change1dPct": _safe_float(change_1d, 2),
                "sma50": _safe_float(sma50, 2),
                "sma200": _safe_float(sma200, 2),
                "distSma50Pct": _safe_float(dist_sma50, 2),
                "distSma200Pct": _safe_float(dist_sma200, 2),
                "rsi14": _safe_float(rsi14, 1),
                "atr14": atr14,
                "atrPct": atr_pct,
                "adx14": adx14,
                "relVolume": rel_vol,
                "rs3mPct": rs_3m_pct,
                "high52w": _safe_float(high52w, 2),
                "pctFromHigh52w": _safe_float(pct_from_high, 2),
                "avgVolume": avg_vol,
                "setup": setup,
                "setupScore": score,
                "nextEarningsDate": None,
                "daysToEarnings": None,
                "earningsWarning": False,
                "sparkline": spark,
            })
        except Exception:
            continue

    rows.sort(key=lambda r: (0 if r["setup"] != "none" else 1, -r["setupScore"], r["ticker"]))

    # Safe ThreadPoolExecutor for earnings lookup (never crashes or hangs on timeout)
    earnings_targets = [r["ticker"] for r in rows[:35]]
    earnings_map = {}
    if earnings_targets:
        pool = concurrent.futures.ThreadPoolExecutor(max_workers=6)
        try:
            futs = [pool.submit(_fetch_earnings_date, sym) for sym in earnings_targets]
            try:
                for fut in concurrent.futures.as_completed(futs, timeout=22):
                    try:
                        sym, dt_iso, days = fut.result()
                        if dt_iso is not None:
                            earnings_map[sym] = (dt_iso, days)
                    except Exception:
                        pass
            except concurrent.futures.TimeoutError:
                pass
        finally:
            pool.shutdown(wait=False, cancel_futures=True)

    for r in rows:
        info = earnings_map.get(r["ticker"])
        if info:
            dt_iso, days = info
            r["nextEarningsDate"] = dt_iso
            r["daysToEarnings"] = days
            r["earningsWarning"] = days is not None and -1 <= days <= 10

    pullback_count = sum(1 for r in rows if r["setup"] == "pullback")
    breakout_count = sum(1 for r in rows if r["setup"] == "breakout")

    return {
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "lastBarDate": last_bar_date,
        "universeSize": valid_count,
        "counts": {
            "pullback": pullback_count,
            "breakout": breakout_count,
            "totalSetups": pullback_count + breakout_count,
        },
        "items": rows,
    }


if __name__ == "__main__":
    extra_arg = sys.argv[1] if len(sys.argv) > 1 else ""
    extras = [x.strip() for x in extra_arg.split(",") if x.strip()] if extra_arg else []
    print(json.dumps(run_screener(extras), ensure_ascii=False))
