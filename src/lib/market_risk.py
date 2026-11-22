"""Realized price risk. No interpolation or substitution of missing history."""
import json
import sys
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf
from fundamental_math import number


def adjusted_returns(frame):
    if frame is None or frame.empty or 'Close' not in frame:
        return pd.Series(dtype=float)
    close = pd.to_numeric(frame['Close'], errors='coerce')
    # Match exchange session dates, not their different midnight UTC offsets.
    close.index = pd.to_datetime(close.index).tz_localize(None).normalize()
    close = close[~close.index.duplicated(keep='last')].sort_index()
    close = close.where(close > 0)
    # pct_change does not fill missing prices; do not bridge a missing session.
    return close.pct_change(fill_method=None).replace([float('inf'), -float('inf')], float('nan')).dropna()


def calculate_risk(stock, benchmark, minimum=180):
    returns = adjusted_returns(stock)
    market = adjusted_returns(benchmark)
    paired = pd.concat([returns.rename('stock'), market.rename('market')], axis=1, join='inner').dropna()
    variance = number(paired['market'].var(ddof=1))
    beta = number(paired['stock'].cov(paired['market']) / variance) if len(paired) >= minimum and variance is not None and variance > 0 else None
    return {
        'volatility': number(returns.std(ddof=1) * (252 ** 0.5) * 100) if len(returns) >= minimum else None,
        'beta': beta, 'benchmark': '^GSPC', 'observations': len(returns),
        'betaObservations': len(paired),
        'start': returns.index.min().strftime('%Y-%m-%d') if len(returns) else None,
        'end': returns.index.max().strftime('%Y-%m-%d') if len(returns) else None,
        'betaStart': paired.index.min().strftime('%Y-%m-%d') if len(paired) else None,
        'betaEnd': paired.index.max().strftime('%Y-%m-%d') if len(paired) else None,
        'retrievedAt': datetime.now(timezone.utc).isoformat(),
        'source': 'Yahoo Finance / yfinance · cálculo propio',
    }


def load_risk(symbol):
    # Exclude today's possibly incomplete daily bar in each exchange timezone.
    def history(ticker):
        try:
            frame = yf.Ticker(ticker).history(period='1y', interval='1d', auto_adjust=True)
            if frame.empty:
                return frame
            today = pd.Timestamp.now(tz=frame.index.tz).date()
            return frame[[d.date() < today for d in frame.index]]
        except Exception:
            return pd.DataFrame()
    return calculate_risk(history(symbol), history('^GSPC'))


if __name__ == '__main__':
    print(json.dumps(load_risk(sys.argv[1]), allow_nan=False))
