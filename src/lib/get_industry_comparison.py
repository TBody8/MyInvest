"""Small, transparent peer sample, not an industry-wide benchmark."""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from statistics import median
import pandas as pd
import yfinance as yf
from fundamental_math import number
from get_company_fundamentals import get_company_fundamentals

METRICS = ['grossMargin', 'operatingMargin', 'netMargin', 'capexToRevenue', 'revenueYoY']


def metrics(point):
    result = {key: point.get(key) for key in METRICS}
    capex, revenue = point.get('capex'), point.get('revenue')
    result['capexToRevenue'] = capex / revenue * 100 if capex is not None and revenue is not None and revenue > 0 else None
    return result


def _peer_profile_fields(info, point):
    rec_mean = number(info.get('recommendationMean'))
    consensus_score = max(0, min(100, round((5.0 - rec_mean) / 4.0 * 100))) if rec_mean is not None and 1.0 <= rec_mean <= 5.0 else None
    current_price = number(info.get('currentPrice') or info.get('regularMarketPrice'))
    target_mean = number(info.get('targetMeanPrice'))
    upside_pct = ((target_mean - current_price) / current_price * 100) if current_price and target_mean and current_price > 0 else None
    forward_pe = number(info.get('forwardPE'))
    peg = number(info.get('trailingPegRatio') or info.get('pegRatio'))
    earn_growth = number(info.get('earningsGrowth'))
    if peg is None and forward_pe is not None and earn_growth is not None and earn_growth > 0.01:
        peg = forward_pe / (earn_growth * 100.0)
    roe = point.get('roe')
    if roe is None:
        raw_roe = number(info.get('returnOnEquity'))
        roe = raw_roe * 100.0 if raw_roe is not None else None
    op_margin = point.get('operatingMargin')
    ocf_bn = point.get('operatingCashConversion')
    return {
        'consensusScore': consensus_score,
        'analystCount': info.get('numberOfAnalystOpinions'),
        'upsidePct': round(upside_pct, 1) if upside_pct is not None else None,
        'peg1Y': round(peg, 2) if peg is not None and peg > 0 else None,
        'forwardPE': round(forward_pe, 1) if forward_pe is not None and forward_pe > 0 else None,
        'roe': round(roe, 1) if roe is not None else None,
        'operatingMargin': round(op_margin, 1) if op_margin is not None else None,
        'ocfToNetIncome': round(ocf_bn / 100.0, 2) if ocf_bn is not None else None,
        'earningsGrowth': earn_growth,
    }


def _valuation_tag(peer_fields, ref_fields):
    eg = peer_fields.get('earningsGrowth')
    p_peg = peer_fields.get('peg1Y')
    r_peg = ref_fields.get('peg1Y')
    p_fpe = peer_fields.get('forwardPE')
    r_fpe = ref_fields.get('forwardPE')
    if eg is not None and eg <= 0 and p_peg is None:
        return 'Sin crecimiento esperado'
    if p_peg is not None and r_peg is not None and r_peg > 0:
        ratio = p_peg / r_peg
        if ratio >= 1.15:
            return 'Más exig.'
        if ratio <= 0.85:
            return 'Menos exig.'
        return 'En línea'
    if p_fpe is not None and r_fpe is not None and r_fpe > 0:
        ratio = p_fpe / r_fpe
        if ratio >= 1.15:
            return 'Más exig.'
        if ratio <= 0.85:
            return 'Menos exig.'
        return 'En línea'
    return '—'


def summarize(company, peers):
    values = metrics(company['point'])
    return [{'key': key, 'company': values[key],
             'median': median(sample) if len(sample) >= 3 else None,
             'count': len(sample)}
            for key in METRICS
            for sample in [[p['metrics'][key] for p in peers if p['metrics'].get(key) is not None]]]


def summarize_peer_columns(peers):
    cols = ['consensusScore', 'upsidePct', 'peg1Y', 'roe', 'operatingMargin', 'ocfToNetIncome']
    out = {}
    for col in cols:
        vals = [p[col] for p in peers if p.get(col) is not None]
        out[col] = round(float(median(vals)), 2) if len(vals) >= 3 else None
    return out


def compare(symbol):
    now = datetime.now(timezone.utc).isoformat()
    base = {'source': 'Yahoo Finance / yfinance', 'retrievedAt': now, 'peers': [], 'metrics': [],
            'peerMedians': {}, 'period': 'annual', 'excluded': 0,
            'methodology': 'Muestra de hasta 8 empresas de la lista de principales compañías de Yahoo para esta industria, excluyendo la empresa consultada. Mediana no ponderada por métrica, mínimo 3 observaciones. No representa toda la industria. Cierres fiscales con diferencia máxima de 120 días; ratios calculados en la divisa de cada empresa.'}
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
    ref_fields = _peer_profile_fields(info, history[-1])
    company = {'ticker': symbol, 'name': info.get('shortName') or symbol,
               'point': history[-1], 'currency': info.get('financialCurrency'),
               **{k: v for k, v in ref_fields.items() if k != 'earningsGrowth'},
               'valuationTag': 'Referencia'}
    base['company'] = {k: v for k, v in company.items() if k != 'point'}
    base['company']['date'] = company['point']['date']
    table = yf.Industry(industry_key).top_companies
    candidates = [str(s) for s in table.index if str(s) != symbol][:12] if table is not None else []
    reference = pd.Timestamp(company['point']['date'])

    def peer(candidate):
        try:
            t = yf.Ticker(candidate)
            profile = t.info or {}
            if profile.get('industryKey') != industry_key or profile.get('quoteType') != 'EQUITY':
                return None
            data = get_company_fundamentals(candidate, 'annual', 'core', t)
            eligible = [p for p in data.get('history', []) if abs((pd.Timestamp(p['date']) - reference).days) <= 120]
            if not eligible:
                return None
            point = min(eligible, key=lambda p: abs((pd.Timestamp(p['date']) - reference).days))
            pf = _peer_profile_fields(profile, point)
            tag = _valuation_tag(pf, ref_fields)
            return {
                'ticker': candidate,
                'name': profile.get('shortName') or candidate,
                'date': point['date'],
                'currency': profile.get('financialCurrency'),
                'metrics': metrics(point),
                **{k: v for k, v in pf.items() if k != 'earningsGrowth'},
                'valuationTag': tag,
            }
        except Exception:
            return None

    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(peer, candidates))
    peers = [p for p in results if p is not None][:8]
    base.update(
        peers=peers,
        excluded=len(candidates) - len(peers),
        metrics=summarize(company, peers),
        peerMedians=summarize_peer_columns(peers),
    )
    available = any(p['median'] is not None and p['company'] is not None for p in base['metrics'])
    return {**base, 'status': 'available' if available else 'unavailable',
            'message': None if available else 'Sin comparación fiable: hacen falta al menos 3 comparables con datos por métrica.'}


if __name__ == '__main__':
    print(json.dumps(compare(sys.argv[1]), ensure_ascii=False, allow_nan=False))
