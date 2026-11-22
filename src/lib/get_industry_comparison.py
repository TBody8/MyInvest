"""Small, transparent peer sample, not an industry-wide benchmark."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from statistics import median
import pandas as pd
import yfinance as yf
from get_company_fundamentals import get_company_fundamentals

METRICS = ['grossMargin', 'operatingMargin', 'netMargin', 'capexToRevenue', 'revenueYoY']


def metrics(point):
    result = {key: point.get(key) for key in METRICS}
    capex, revenue = point.get('capex'), point.get('revenue')
    result['capexToRevenue'] = capex / revenue * 100 if capex is not None and revenue is not None and revenue > 0 else None
    return result


def summarize(company, peers):
    values = metrics(company['point'])
    return [{'key': key, 'company': values[key],
             'median': median(sample) if len(sample) >= 3 else None,
             'count': len(sample)}
            for key in METRICS
            for sample in [[p['metrics'][key] for p in peers if p['metrics'].get(key) is not None]]]


def compare(symbol):
    now = datetime.now(timezone.utc).isoformat()
    base = {'source': 'Yahoo Finance / yfinance', 'retrievedAt': now, 'peers': [], 'metrics': [],
            'period': 'annual', 'excluded': 0,
            'methodology': 'Muestra de hasta 6 empresas de la lista de principales compañías de Yahoo para esta industria, excluyendo la empresa consultada. Mediana no ponderada por métrica, mínimo 3 observaciones. No representa toda la industria. Cierres fiscales con diferencia máxima de 120 días; ratios calculados en la divisa de cada empresa.'}
    ticker = yf.Ticker(symbol)
    info = ticker.info or {}
    industry_key = info.get('industryKey')
    base['industry'] = info.get('industry')
    if info.get('quoteType') != 'EQUITY' or not industry_key or info.get('sector') in ('Financial Services', 'Real Estate'):
        return {**base, 'status': 'unavailable', 'message': 'Sin comparación fiable: cobertura insuficiente o industria que requiere métricas específicas (financieras/inmobiliarias).'}
    company_data = get_company_fundamentals(symbol, 'annual', 'core', ticker)
    history = company_data.get('history') or []
    if not history:
        return {**base, 'status': 'unavailable', 'message': 'Sin comparación fiable: no hay cuentas anuales de referencia.'}
    company = {'ticker': symbol, 'name': info.get('shortName') or symbol,
               'point': history[-1], 'currency': info.get('financialCurrency')}
    base['company'] = {k: v for k, v in company.items() if k != 'point'}
    base['company']['date'] = company['point']['date']
    table = yf.Industry(industry_key).top_companies
    candidates = [str(s) for s in table.index if str(s) != symbol][:10] if table is not None else []
    reference = pd.Timestamp(company['point']['date'])

    def peer(candidate):
        try:
            t = yf.Ticker(candidate)
            profile = t.info or {}
            # Never infer an industry match from the name or the suggested list.
            if profile.get('industryKey') != industry_key or profile.get('quoteType') != 'EQUITY':
                return None
            data = get_company_fundamentals(candidate, 'annual', 'core', t)
            eligible = [p for p in data.get('history', []) if abs((pd.Timestamp(p['date']) - reference).days) <= 120]
            if not eligible:
                return None
            point = min(eligible, key=lambda p: abs((pd.Timestamp(p['date']) - reference).days))
            return {'ticker': candidate, 'name': profile.get('shortName') or candidate, 'date': point['date'],
                    'currency': profile.get('financialCurrency'), 'metrics': metrics(point)}
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(peer, candidates))
    peers = [p for p in results if p is not None][:6]
    base.update(peers=peers, excluded=len(candidates) - len(peers), metrics=summarize(company, peers))
    available = any(p['median'] is not None and p['company'] is not None for p in base['metrics'])
    return {**base, 'status': 'available' if available else 'unavailable',
            'message': None if available else 'Sin comparación fiable: hacen falta al menos 3 comparables con datos por métrica.'}


if __name__ == '__main__':
    print(json.dumps(compare(sys.argv[1]), ensure_ascii=False, allow_nan=False))
