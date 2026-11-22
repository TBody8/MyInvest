import sys
import json
import warnings
from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf

warnings.simplefilter('ignore')

def get_insider_transactions(raw_ticker, period='1y'):
    ticker = raw_ticker.split('_')[0].strip().upper()
    mapping_file = Path(__file__).with_name('marketSymbols.json')
    if mapping_file.exists():
        mapping = json.loads(mapping_file.read_text())
        symbol = mapping.get(ticker, ticker)
    else:
        symbol = ticker

    # Normalizar período para compatibilidad con yfinance ('6m' -> '6mo', '1m' -> '1mo', etc.)
    period_clean = str(period).strip().lower()
    period_map = {
        '1m': '1mo',
        '1mo': '1mo',
        '3m': '3mo',
        '3mo': '3mo',
        '6m': '6mo',
        '6mo': '6mo',
        '1y': '1y',
        '2y': '2y',
        '5y': '5y',
        'ytd': 'ytd',
        'max': 'max'
    }
    yf_period = period_map.get(period_clean, period_clean)

    try:
        t = yf.Ticker(symbol)
        info = t.info or {}
        currency = info.get('currency', 'USD')
        
        # 1. Obtener histórico de precios
        hist = t.history(period=yf_period)
        if hist is None or hist.empty:
            return {'error': f'Sin datos de cotización para {ticker}', 'ticker': ticker}

        price_series = []
        date_price_map = {}
        for idx, row in hist.iterrows():
            d_str = idx.strftime('%Y-%m-%d')
            c_val = round(float(row['Close']), 2)
            price_series.append({
                'date': d_str,
                'close': c_val
            })
            date_price_map[d_str] = c_val

        # 2. Obtener transacciones de insiders (SEC Form 4)
        df_insiders = t.insider_transactions
        transactions = []
        total_bought_usd = 0.0
        total_sold_usd = 0.0
        buy_count = 0
        sell_count = 0

        if df_insiders is not None and not df_insiders.empty:
            for _, row in df_insiders.iterrows():
                start_date = row.get('Start Date')
                if pd.isnull(start_date):
                    continue
                d_str = pd.to_datetime(start_date).strftime('%Y-%m-%d')
                
                # Filtrar solo las fechas dentro del rango del histórico
                if price_series and d_str < price_series[0]['date']:
                    continue

                text = str(row.get('Text', ''))
                trans_type_raw = str(row.get('Transaction', ''))
                combined_desc = f"{text} {trans_type_raw}".lower()

                # Clasificación de la transacción
                if 'purchase' in combined_desc or 'buy' in combined_desc:
                    tx_type = 'buy'
                elif 'sale' in combined_desc or 'sell' in combined_desc:
                    tx_type = 'sell'
                elif 'option' in combined_desc or 'exercise' in combined_desc:
                    tx_type = 'option'
                elif 'award' in combined_desc or 'grant' in combined_desc:
                    tx_type = 'grant'
                elif 'gift' in combined_desc:
                    tx_type = 'gift'
                else:
                    tx_type = 'other'

                shares = int(row.get('Shares')) if pd.notnull(row.get('Shares')) else 0
                val = float(row.get('Value')) if pd.notnull(row.get('Value')) else 0.0
                price = round(val / shares, 2) if shares > 0 and val > 0 else date_price_map.get(d_str, None)

                if tx_type == 'buy':
                    total_bought_usd += val
                    buy_count += 1
                elif tx_type == 'sell':
                    total_sold_usd += val
                    sell_count += 1

                transactions.append({
                    'date': d_str,
                    'insider': str(row.get('Insider', 'Desconocido')),
                    'position': str(row.get('Position', 'Directivo')),
                    'type': tx_type,
                    'shares': shares,
                    'value': val,
                    'price': price,
                    'text': text
                })

        # 3. Combinar eventos sobre la serie temporal
        date_transactions = {}
        for tx in transactions:
            d = tx['date']
            if d not in date_transactions:
                date_transactions[d] = {'buys': [], 'sells': [], 'others': []}
            if tx['type'] == 'buy':
                date_transactions[d]['buys'].append(tx)
            elif tx['type'] == 'sell':
                date_transactions[d]['sells'].append(tx)
            else:
                date_transactions[d]['others'].append(tx)

        timeline = []
        for p in price_series:
            d = p['date']
            tx_info = date_transactions.get(d)
            buys = tx_info['buys'] if tx_info else []
            sells = tx_info['sells'] if tx_info else []
            
            timeline.append({
                'date': d,
                'close': p['close'],
                'buyPrice': p['close'] if buys else None,
                'sellPrice': p['close'] if sells else None,
                'hasBuy': len(buys) > 0,
                'hasSell': len(sells) > 0,
                'buyCount': len(buys),
                'sellCount': len(sells),
                'buyValue': sum(b['value'] for b in buys),
                'sellValue': sum(s['value'] for s in sells),
                'buys': buys,
                'sells': sells
            })

        return {
            'ticker': ticker,
            'currency': currency,
            'summary': {
                'totalBoughtUsd': round(total_bought_usd, 2),
                'totalSoldUsd': round(total_sold_usd, 2),
                'buyCount': buy_count,
                'sellCount': sell_count,
                'netFlowUsd': round(total_bought_usd - total_sold_usd, 2)
            },
            'timeline': timeline,
            'transactions': transactions[:60], # Últimas 60 para la tabla
            'retrievedAt': datetime.now(timezone.utc).isoformat()
        }

    except Exception as e:
        return {'error': str(e), 'ticker': ticker}


if __name__ == '__main__':
    t_arg = sys.argv[1] if len(sys.argv) > 1 else 'NVDA'
    period_arg = sys.argv[2] if len(sys.argv) > 2 else '1y'
    res = get_insider_transactions(t_arg, period_arg)
    print(json.dumps(res, ensure_ascii=False))
