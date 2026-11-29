import sys
import json
import math
import warnings
from pathlib import Path
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from urllib.parse import quote
import xml.etree.ElementTree as ET
import pandas as pd
import yfinance as yf

warnings.simplefilter('ignore')

def is_etf(symbol, name=''):
    s = symbol.upper().split('_')[0].split('.')[0]
    known = {
        'IUSQ', '6AQQ', 'IS3N', 'IUSN', 'IS0E', 'VWCE', 'IWDA', 'SPY', 'QQQ', 'VOO', 'VTI',
        'VGWE', 'VGWL', 'VHYL', 'VUSA', 'VUAA', 'SXR8', 'CSPX', 'QDVE', 'MEUD', 'EQAC', 'SCHD'
    }
    if s in known:
        return True
    n = name.upper()
    return any(k in n for k in ['ETF', 'UCITS', 'ISHARES', 'AMUNDI', 'SWAP', 'INDEX', 'VANGUARD', 'XTRACKERS', 'INVESCO', 'SPDR', 'LYXOR'])

def analyze_ticker(raw_ticker, name=''):
    ticker = raw_ticker.split('_')[0].strip().upper()
    mapping_file = Path(__file__).with_name('marketSymbols.json')
    if mapping_file.exists():
        try:
            mapping = json.loads(mapping_file.read_text(encoding='utf-8'))
            symbol = mapping.get(ticker, ticker)
        except Exception:
            symbol = ticker
    else:
        symbol = ticker

    # Si es un ETF del Suelo, siempre es DCA sistemático
    if is_etf(symbol, name):
        return {
            'ticker': ticker,
            'isEtf': True,
            'signal': 'buy',
            'score': 85,
            'label': 'DCA Sistemático',
            'badgeColor': 'sky',
            'metrics': {'type': 'ETF Suelo'},
            'reason': 'Pilar estructural del patrimonio. Inversión pasiva regular sin market timing.'
        }

    try:
        t = yf.Ticker(symbol)
        info = t.info or {}
        cur_price = info.get('currentPrice') or info.get('regularMarketPrice') or 0.0

        # 1. Análisis Técnico (Serie histórica 3 meses)
        hist = t.history(period='3mo')
        rsi = 50.0
        sma50 = None
        pullback = 0.0
        tech_score = 20 # Neutro inicial (sobre 40)

        if hist is not None and len(hist) >= 15:
            closes = hist['Close']
            if cur_price == 0.0:
                cur_price = float(closes.iloc[-1])

            # RSI 14
            delta = closes.diff()
            gain = delta.where(delta > 0, 0)
            loss = -delta.where(delta < 0, 0)
            avg_gain = gain.rolling(14).mean()
            avg_loss = loss.rolling(14).mean()
            rs = avg_gain / avg_loss.replace(0, 0.0001)
            rsi_val = 100 - (100 / (1 + rs))
            rsi = round(float(rsi_val.iloc[-1]), 1) if not pd.isna(rsi_val.iloc[-1]) else 50.0

            # SMA 50
            if len(closes) >= 50:
                sma50 = round(float(closes.tail(50).mean()), 2)

            # Pullback desde máximo local (3M)
            high_3m = float(hist['High'].max())
            if high_3m > 0 and cur_price > 0:
                pullback = round(((cur_price - high_3m) / high_3m) * 100, 1)

            # Calificación Técnica (40 puntos máx)
            # RSI ideal para acumular: 35 a 55 (pullback sano)
            if 35 <= rsi <= 55:
                tech_score = 30
            elif rsi < 35:
                # Muy sobrevendido (oportunidad si no es quiebra)
                tech_score = 25
            elif 55 < rsi <= 68:
                tech_score = 15
            else:
                # RSI > 68 (Sobrecompra / fomo)
                tech_score = 0

            # Bonus por posición frente a SMA 50
            if sma50 and cur_price >= sma50:
                tech_score += 10
            elif pullback <= -20.0 and rsi < 45:
                # Fuerte descuento con consolidación
                tech_score += 5

        # 2. Consenso Fundamental y Wall Street (35 puntos máx)
        rec = str(info.get('recommendationKey', 'none')).lower()
        raw_target = info.get('targetMeanPrice')
        target_mean = float(raw_target) if isinstance(raw_target, (int, float)) and math.isfinite(raw_target) else None
        upside = None
        fund_score = 15 # Neutro inicial

        if target_mean and cur_price > 0:
            upside = round(((target_mean - cur_price) / cur_price) * 100, 1)

        if 'strong_buy' in rec or 'strongbuy' in rec:
            fund_score = 25
        elif 'buy' in rec:
            fund_score = 20
        elif 'hold' in rec:
            fund_score = 8
        elif 'underperform' in rec or 'sell' in rec:
            fund_score = 0
        else:
            fund_score = 10

        # Upside bonus
        if upside is not None:
            if upside >= 25.0:
                fund_score += 10
            elif upside >= 10.0:
                fund_score += 5
            elif upside < 0:
                # Ya cotiza por encima del precio objetivo
                fund_score = max(0, fund_score - 10)

        # 3. Smart Money e Insiders (25 puntos máx)
        smart_score = 12 # Neutro por defecto
        insider_status = 'Neutral'

        # Comprobar compras recientes en base de datos local del Congreso y Form 4
        try:
            insiders_df = t.insider_transactions
            if insiders_df is not None and not insiders_df.empty:
                buys = 0
                sells = 0
                for _, row in insiders_df.head(10).iterrows():
                    txt = f"{row.get('Text', '')} {row.get('Transaction', '')}".lower()
                    if 'purchase' in txt or 'buy' in txt:
                        buys += 1
                    elif 'sale' in txt or 'sell' in txt:
                        sells += 1
                if buys > sells:
                    smart_score = 22
                    insider_status = 'Acumulación Directiva'
                elif sells > buys and sells >= 3:
                    smart_score = 5
                    insider_status = 'Ventas Directivas'
        except Exception:
            pass

        # Total Score (0 a 100)
        total_score = min(100, max(0, tech_score + fund_score + smart_score))

        # Diagnóstico y Etiqueta
        if total_score >= 60:
            signal = 'buy'
            label = 'Momento Óptimo (BUY)'
            badge_color = 'emerald'
        elif total_score >= 42:
            signal = 'hold'
            label = 'Esperar Pullback (HOLD)'
            badge_color = 'amber'
        else:
            signal = 'sell'
            label = 'Precaución (AVOID)'
            badge_color = 'rose'

        # Construir resumen legible
        reasons = []
        if rsi > 68:
            reasons.append(f'RSI alto ({rsi}) sobreextendido')
        elif 35 <= rsi <= 55:
            reasons.append(f'RSI sano ({rsi}) en retroceso')
        elif rsi < 35:
            reasons.append(f'RSI sobrevendido ({rsi})')

        if upside is not None:
            reasons.append(f'Potencial Wall St: {upside > 0 and "+" or ""}{upside}%')
        if rec and rec != 'none':
            reasons.append(f'Consenso: {rec.capitalize()}')
        if insider_status != 'Neutral':
            reasons.append(insider_status)

        reason_str = ' · '.join(reasons) if reasons else 'Sin datos suficientes para evaluar momento.'

        return {
            'ticker': ticker,
            'isEtf': False,
            'signal': signal,
            'score': total_score,
            'label': label,
            'badgeColor': badge_color,
            'metrics': {
                'rsi': rsi,
                'upside': upside,
                'targetPrice': target_mean,
                'currentPrice': cur_price,
                'recommendation': rec,
                'pullback': pullback,
                'sma50': sma50,
                'insiderTrend': insider_status
            },
            'reason': reason_str
        }
    except Exception as e:
        return {
            'ticker': ticker,
            'isEtf': False,
            'signal': 'hold',
            'score': 50,
            'label': 'HOLD (Sin datos)',
            'badgeColor': 'amber',
            'metrics': {},
            'reason': f'Error evaluando momento: {str(e)}'
        }

def analyze_all(tickers):
    results = {}
    for t_str in tickers:
        t_clean = t_str.strip().upper()
        if not t_clean:
            continue
        results[t_clean] = analyze_ticker(t_clean)
    return results

if __name__ == '__main__':
    args = sys.argv[1:] if len(sys.argv) > 1 else ['IUSQ', 'NVDA', 'AVGO', 'NFLX', 'VST', 'CVX']
    res = analyze_all(args)
    print(json.dumps(res, ensure_ascii=False, allow_nan=False))
