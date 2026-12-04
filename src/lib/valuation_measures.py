import pandas as pd

from fundamental_math import number, value


METRICS = {
    'trailingPE': ('Trailing P/E', 'PeRatio'),
    'forwardPE': ('Forward P/E', 'ForwardPeRatio'),
    'priceToSales': ('Price/Sales', 'PsRatio'),
    'enterpriseToEbitda': ('Enterprise Value/EBITDA', 'EnterprisesValueEBITDARatio'),
    'enterpriseToRevenue': ('Enterprise Value/Revenue', 'EnterprisesValueRevenueRatio'),
}


def _norm_currency(c):
    return 'GBP' if c in ('GBp', 'GBX') else c


def _nearest_close(price_series, target_date):
    if price_series is None or price_series.empty:
        return None
    diffs = (price_series.index - target_date).map(lambda td: abs(td.days))
    min_pos = int(diffs.argmin())
    if diffs[min_pos] > 10:
        return None
    return number(price_series.iloc[min_pos])


def _collect_quarterly_eps(ticker, info):
    """Build sorted list of (Timestamp, eps) from Yahoo earnings_history, quarterly_financials, and estimates."""
    by_date = {}
    quote_cur = (info or {}).get('currency')
    fin_cur = (info or {}).get('financialCurrency')
    same_cur = not quote_cur or not fin_cur or _norm_currency(quote_cur) == _norm_currency(fin_cur)

    # 1. Yahoo earnings_history (analyst EPS in trading currency — works even for ADRs like BABA)
    try:
        eh = ticker.earnings_history
        if eh is not None and not eh.empty:
            for idx, row in eh.iterrows():
                dt = pd.to_datetime(idx, errors='coerce')
                if pd.isna(dt):
                    continue
                dt = dt.tz_localize(None) if dt.tzinfo is not None else dt
                eps = number(row.get('epsActual'))
                if eps is None:
                    eps = number(row.get('epsEstimate'))
                if eps is not None:
                    by_date[dt] = eps
    except Exception:
        pass

    # 2. Supplement from quarterly_financials when financialCurrency matches quote currency
    if same_cur:
        try:
            qfin = ticker.quarterly_financials
            qbs = ticker.quarterly_balance_sheet
            if qfin is not None and not qfin.empty:
                for col in qfin.columns:
                    dt = pd.to_datetime(col, errors='coerce')
                    if pd.isna(dt):
                        continue
                    dt = dt.tz_localize(None) if dt.tzinfo is not None else dt
                    if any(abs((dt - existing).days) <= 20 for existing in by_date):
                        continue
                    eps = value(qfin, ['Diluted EPS', 'Basic EPS'], col)
                    if eps is None:
                        ni = value(qfin, ['Net Income Common Stockholders', 'Net Income'], col)
                        sh = value(qfin, ['Diluted Average Shares', 'Basic Average Shares'], col)
                        if sh is None and qbs is not None:
                            sh = value(qbs, ['Ordinary Shares Number', 'Share Issued'], col)
                        if ni is not None and sh is not None and sh > 0:
                            eps = ni / sh
                    if eps is not None:
                        by_date[dt] = eps
        except Exception:
            pass

    # 3. Forward annual & quarterly consensus EPS
    forward_annual_eps = number((info or {}).get('forwardEps'))
    try:
        ee = ticker.earnings_estimate
        if ee is not None and not ee.empty and 'avg' in ee.columns:
            if forward_annual_eps is None:
                for code in ('+1y', '0y'):
                    if code in ee.index:
                        cand = number(ee.loc[code, 'avg'])
                        if cand is not None and cand > 0:
                            forward_annual_eps = cand
                            break
            last_dt = max(by_date.keys()) if by_date else pd.Timestamp.utcnow().tz_localize(None)
            for offset_q, code in ((1, '0q'), (2, '+1q')):
                if code in ee.index:
                    est_q = number(ee.loc[code, 'avg'])
                    if est_q is not None:
                        q_dt = last_dt + pd.Timedelta(days=91 * offset_q)
                        if not any(abs((q_dt - existing).days) <= 20 for existing in by_date):
                            by_date[q_dt] = est_q
    except Exception:
        pass

    return sorted(by_date.items(), key=lambda pair: pair[0]), forward_annual_eps


def _fill_missing_forward_pe(dated_points, ticker, info):
    if not dated_points or ticker is None:
        return
    if all(item.get('forwardPE') is not None for _, item in dated_points):
        return
    quote_cur = (info or {}).get('currency')
    fin_cur = (info or {}).get('financialCurrency')
    if quote_cur and fin_cur and _norm_currency(quote_cur) != _norm_currency(fin_cur):
        return

    try:
        hist = ticker.history(period='3y', interval='1d', auto_adjust=False)
        if hist is None or hist.empty or 'Close' not in hist.columns:
            return
        closes = hist['Close'].dropna()
        if closes.index.tz is not None:
            closes.index = closes.index.tz_localize(None)
    except Exception:
        return

    q_eps, forward_annual_eps = _collect_quarterly_eps(ticker, info)
    if not q_eps and not forward_annual_eps:
        return

    quote_cur = (info or {}).get('currency')
    is_pence = quote_cur in ('GBp', 'GBX')

    for date, item in dated_points:
        if item.get('forwardPE') is not None:
            continue
        dt_naive = date.tz_localize(None) if date.tzinfo is not None else date
        px = _nearest_close(closes, dt_naive)
        if px is None or px <= 0:
            continue
        if is_pence:
            px = px / 100.0

        future_qs = [eps for qd, eps in q_eps if 10 < (qd - dt_naive).days <= 400][:4]
        ntm_eps = None
        if len(future_qs) == 4:
            ntm_eps = sum(future_qs)
        elif len(future_qs) > 0 and forward_annual_eps is not None and forward_annual_eps > 0:
            ntm_eps = sum(future_qs) + ((4 - len(future_qs)) / 4.0) * forward_annual_eps
        elif forward_annual_eps is not None and forward_annual_eps > 0 and (pd.Timestamp.utcnow().tz_localize(None) - dt_naive).days <= 190:
            ntm_eps = forward_annual_eps

        if ntm_eps is not None and ntm_eps > 0:
            fpe = px / ntm_eps
            if 0.5 <= fpe <= 500:
                item['forwardPE'] = round(fpe, 2)


def historical_valuation_measures(frame, ticker=None, info=None):
    if frame is None or frame.empty:
        return []
    # Yahoo/yfinance returns metrics as rows and periods as columns; accept the
    # older transposed format too, but never present "Current" as historical.
    rows = frame.T if any(label in frame.index for labels in METRICS.values() for label in labels) else frame
    points = []
    for period, row in rows.iterrows():
        date = pd.to_datetime(period, errors='coerce')
        if pd.isna(date):
            continue
        item = {'period': date.strftime('%d/%m/%Y')}
        for key, labels in METRICS.items():
            item[key] = next((n for label in labels if (n := number(row.get(label))) is not None), None)
        if any(item[key] is not None for key in METRICS):
            points.append((date, item))
    points = sorted(points, key=lambda pair: pair[0], reverse=True)
    if ticker is not None:
        _fill_missing_forward_pe(points, ticker, info)
    return [item for _, item in points]
