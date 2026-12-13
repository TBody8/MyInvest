import sys
import json
import warnings
from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf
from fundamental_math import number, value, financial_point, add_yoy
from valuation_measures import historical_valuation_measures
from sec_edgar_history import fetch_sec_statements, merge_statement_frames

warnings.simplefilter('ignore')


def optional(call, default=None):
    try:
        result = call()
        return result if result is not None else default
    except Exception:
        return default


def _extract_next_earnings(info, ticker_obj):
    now_date = datetime.now(timezone.utc).date()
    candidates = []
    for key in ('earningsCallTimestampStart', 'earningsTimestampStart', 'earningsTimestamp'):
        ts = info.get(key)
        if isinstance(ts, (int, float)) and ts > 0:
            try:
                d = datetime.fromtimestamp(ts, tz=timezone.utc).date()
                if (d - now_date).days >= -1:
                    candidates.append(d)
            except Exception:
                pass
    if not candidates:
        cal = optional(lambda: ticker_obj.calendar)
        if isinstance(cal, dict):
            raw_dates = cal.get('Earnings Date') or cal.get('Earnings High') or []
            if not isinstance(raw_dates, (list, tuple)):
                raw_dates = [raw_dates]
            for item in raw_dates:
                try:
                    d = item.date() if hasattr(item, 'date') else item
                    if hasattr(d, 'isoformat') and (d - now_date).days >= -1:
                        candidates.append(d)
                except Exception:
                    pass
    if not candidates:
        return None, False
    chosen = min(candidates)
    return chosen.isoformat(), bool(info.get('isEarningsDateEstimate'))


def get_company_fundamentals(raw_ticker, period_type='annual', section='full', shared_ticker=None):
    ticker = raw_ticker.split('_')[0].strip().upper()
    mapping = json.loads(Path(__file__).with_name('marketSymbols.json').read_text())
    symbol = mapping.get(ticker, ticker)
    try:
        t = shared_ticker if shared_ticker is not None else yf.Ticker(symbol)
        info = t.info or {}
        if not info or not (info.get('shortName') or info.get('longName')):
            return {'error': 'No se han encontrado datos de esta empresa', 'ticker': ticker}
        quarterly = period_type in ('quarterly', 'ttm')
        with_statements = section in ('full', 'core')
        fin = (t.quarterly_financials if quarterly else t.financials) if with_statements else pd.DataFrame()
        cf = (t.quarterly_cashflow if quarterly else t.cashflow) if with_statements else pd.DataFrame()
        bs = (t.quarterly_balance_sheet if quarterly else t.balance_sheet) if with_statements else pd.DataFrame()
        sec_enriched = False
        if with_statements and (info.get('quoteType') or '').upper() == 'EQUITY':
            try:
                sec_bundle = fetch_sec_statements(
                    symbol,
                    quarterly=quarterly,
                    financial_currency=info.get('financialCurrency'),
                )
                if sec_bundle is not None:
                    sec_fin, sec_cf, sec_bs = sec_bundle
                    max_cols = 20 if quarterly else 8
                    fin = merge_statement_frames(fin, sec_fin, max_cols=max_cols)
                    cf = merge_statement_frames(cf, sec_cf, max_cols=max_cols)
                    bs = merge_statement_frames(bs, sec_bs, max_cols=max_cols)
                    sec_enriched = True
            except Exception:
                pass
        columns = sorted([c for c in fin.columns if value(fin, ['Total Revenue', 'Operating Revenue'], c) is not None]) if fin is not None else []
        history = []
        for idx, col in enumerate(columns):
            if period_type == 'ttm':
                if idx < 3:
                    continue
                dates = columns[idx - 3:idx + 1]
                if any(not 65 <= (dates[i] - dates[i-1]).days <= 115 for i in range(1, 4)):
                    continue
                label = 'TTM ' + col.strftime('%m/%y')
            else:
                dates = [col]
                # Month/year avoids mislabelling fiscal quarters as calendar quarters.
                label = col.strftime('%m/%y') if quarterly else col.strftime('%m/%Y')
            history.append(financial_point(fin, cf, bs, dates, label, annualized=period_type != 'quarterly'))
        history = add_yoy(history)
        margin_fields = ['grossMargin', 'ebitdaMargin', 'operatingMargin', 'netMargin', 'fcfMargin', 'roe', 'roic', 'cashConversion', 'capexCoverage', 'currentRatio', 'netDebtToEbitda']
        medians = {key: number(pd.Series([p[key] for p in history if p[key] is not None], dtype=float).median()) for key in margin_fields}

        def _norm_cur(c):
            return 'GBP' if c in ('GBp', 'GBX') else c

        forecasts = []
        # TTM observations have no directly comparable quarterly consensus.
        if section in ('full', 'estimates') and period_type != 'ttm' and _norm_cur(info.get('financialCurrency')) == _norm_cur(info.get('currency')):
            rev_est = optional(lambda: t.revenue_estimate)
            earn_est = optional(lambda: t.earnings_estimate)
            periods = [('0y', 'Ejercicio actual (E)'), ('+1y', 'Ejercicio siguiente (E)')] if period_type == 'annual' else [('0q', 'Trimestre actual (E)'), ('+1q', 'Trimestre siguiente (E)')]
            for code, label in periods:
                def estimate(frame, key):
                    return number(frame.loc[code, key]) if frame is not None and code in frame.index and key in frame.columns else None
                rev = estimate(rev_est, 'avg')
                eps = estimate(earn_est, 'avg')
                if rev is None and eps is None:
                    continue
                growth = estimate(rev_est, 'growth')
                eps_growth = estimate(earn_est, 'growth')
                forecasts.append({'period': 'Actual E' if code.startswith('0') else 'Siguiente E', 'label': label, 'code': code, 'isForecast': True,
                    'revenue': rev, 'revenueYoY': growth * 100 if growth is not None else None,
                    'revenueLow': estimate(rev_est, 'low'), 'revenueHigh': estimate(rev_est, 'high'),
                    'eps': eps, 'epsYoY': eps_growth * 100 if eps_growth is not None else None,
                    'netIncome': None, 'netMargin': None, 'numberOfAnalysts': estimate(earn_est, 'numberOfAnalysts')})

        keys = {'trailingPE': 'trailingPE', 'forwardPE': 'forwardPE', 'pegRatio': 'trailingPegRatio',
                'priceToSales': 'priceToSalesTrailing12Months', 'enterpriseToEbitda': 'enterpriseToEbitda',
                'enterpriseToRevenue': 'enterpriseToRevenue', 'priceToBook': 'priceToBook', 'beta': 'beta',
                'targetMeanPrice': 'targetMeanPrice', 'targetHighPrice': 'targetHighPrice', 'targetLowPrice': 'targetLowPrice'}
        valuation = {key: number(info.get(source)) for key, source in keys.items()}
        if valuation.get('pegRatio') is None:
            peg_alt = number(info.get('pegRatio'))
            if peg_alt is not None and peg_alt > 0:
                valuation['pegRatio'] = peg_alt
            else:
                fpe = valuation.get('forwardPE')
                eg = number(info.get('earningsGrowth'))
                if fpe is not None and fpe > 0 and eg is not None and eg > 0.01:
                    valuation['pegRatio'] = round(fpe / (eg * 100.0), 2)
        # trailingAnnualDividendYield is a fraction; on GBp/GBX Yahoo divides GBP dividend by pence price (100x too small).
        quote_cur = info.get('currency')
        if quote_cur in ('GBp', 'GBX'):
            div_rate = number(info.get('trailingAnnualDividendRate'))
            cur_px = number(info.get('currentPrice') or info.get('regularMarketPrice'))
            if div_rate is not None and cur_px is not None and cur_px > 0:
                div_yield_pct = div_rate / (cur_px / 100.0) * 100.0
            else:
                div_yield_pct = number(info.get('dividendYield'))
        else:
            dy = number(info.get('trailingAnnualDividendYield'))
            div_yield_pct = dy * 100.0 if dy is not None else None
        valuation.update(dividendYield=div_yield_pct,
                         recommendationKey=(info.get('recommendationKey') or 'N/D').upper(),
                         numberOfAnalystOpinions=info.get('numberOfAnalystOpinions'))
        historical_multiples = historical_valuation_measures(optional(lambda: t.get_valuation_measures()), ticker=t, info=info) if section in ('full', 'valuation') else []
        quote_type = (info.get('quoteType') or '').upper() or None
        next_earnings_date, next_earnings_est = (
            _extract_next_earnings(info, t) if quote_type != 'ETF' else (None, False)
        )
        etf_profile = None
        if quote_type == 'ETF':
            raw_ter = number(info.get('netExpenseRatio'))
            if raw_ter is None:
                raw_ann = number(info.get('annualReportExpenseRatio'))
                raw_ter = raw_ann * 100 if raw_ann is not None and raw_ann < 0.2 else raw_ann
            raw_yield = number(info.get('yield'))
            raw_ytd = number(info.get('ytdReturn'))
            raw_3y = number(info.get('threeYearAverageReturn'))
            raw_5y = number(info.get('fiveYearAverageReturn'))
            etf_profile = {
                'fundFamily': info.get('fundFamily') or None,
                'category': info.get('category') or None,
                'expenseRatio': raw_ter,
                'totalAssets': number(info.get('totalAssets')),
                'yieldPct': raw_yield * 100 if raw_yield is not None else None,
                'ytdReturnPct': raw_ytd,
                'threeYearReturnPct': raw_3y * 100 if raw_3y is not None and abs(raw_3y) <= 1.0 else raw_3y,
                'fiveYearReturnPct': raw_5y * 100 if raw_5y is not None and abs(raw_5y) <= 1.0 else raw_5y,
            }
        return {
            'profile': {'ticker': ticker, 'symbol': symbol, 'name': info.get('longName') or info.get('shortName'),
                'quoteType': quote_type, 'etfProfile': etf_profile,
                'sector': info.get('sector') or ('ETF / Fondo' if quote_type == 'ETF' else 'N/D'),
                'industry': info.get('industry') or info.get('category') or 'N/D', 'country': info.get('country'),
                'website': info.get('website'), 'currency': info.get('currency') or None,
                'businessDescription': info.get('longBusinessSummary') or None,
                'financialCurrency': info.get('financialCurrency') or None,
                'currentPrice': number(info.get('currentPrice') or info.get('regularMarketPrice')),
                'changePercent': number(info.get('regularMarketChangePercent')), 'marketCap': number(info.get('marketCap')),
                'enterpriseValue': number(info.get('enterpriseValue')),
                'nextEarningsDate': next_earnings_date,
                'nextEarningsEstimated': next_earnings_est,
                'logoUrl': f'https://assets.parqet.com/logos/symbol/{ticker}'},
            'periodType': period_type, 'history': history, 'forecasts': forecasts, 'medians': medians,
            'valuation': valuation, 'historicalMultiples': historical_multiples,
            'retrievedAt': datetime.now(timezone.utc).isoformat(),
            'source': 'Yahoo Finance + SEC EDGAR' if sec_enriched else 'Yahoo Finance / yfinance',
        }
    except Exception as exc:
        return {'error': str(exc), 'ticker': ticker}


if __name__ == '__main__':
    symbol = sys.argv[1] if len(sys.argv) > 1 else 'NVDA'
    period = sys.argv[2] if len(sys.argv) > 2 else 'annual'
    section = sys.argv[3] if len(sys.argv) > 3 else 'full'
    if period == 'quarterly_bundle':
        shared = yf.Ticker(symbol)
        result = {p: get_company_fundamentals(symbol, p, 'core', shared) for p in ('quarterly', 'ttm')}
    else:
        result = get_company_fundamentals(symbol, period, section)
    print(json.dumps(result, ensure_ascii=False, allow_nan=False))
