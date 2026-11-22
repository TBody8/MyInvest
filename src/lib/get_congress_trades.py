import sys
import json
import warnings
from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf

warnings.simplefilter('ignore')

def get_congress_trades(raw_ticker, period='1y'):
    ticker = raw_ticker.split('_')[0].strip().upper()
    mapping_file = Path(__file__).with_name('marketSymbols.json')
    if mapping_file.exists():
        try:
            mapping = json.loads(mapping_file.read_text())
            symbol = mapping.get(ticker, ticker)
        except Exception:
            symbol = ticker
    else:
        symbol = ticker

    period_clean = str(period).strip().lower()
    period_map = {
        '6m': '6mo',
        '6mo': '6mo',
        '1y': '1y',
        '2y': '2y',
        'max': 'max'
    }
    yf_period = period_map.get(period_clean, '1y')

    try:
        t = yf.Ticker(symbol)
        info = t.info or {}
        currency = info.get('currency', 'USD')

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

        # Cargar base de datos del Congreso (STOCK Act)
        db_file = Path(__file__).with_name('congress_trades_data.json')
        all_congress_trades = []
        if db_file.exists():
            try:
                all_congress_trades = json.loads(db_file.read_text(encoding='utf-8'))
            except Exception:
                all_congress_trades = []

        # Filtrar por ticker
        matched_trades = [tr for tr in all_congress_trades if tr.get('ticker') == symbol or tr.get('ticker') == ticker]

        transactions = []
        total_bought_usd = 0.0
        total_sold_usd = 0.0
        buy_count = 0
        sell_count = 0

        # Encontrar la fecha más cercana en la serie de precios si la fecha exacta cayó en fin de semana
        sorted_dates = [p['date'] for p in price_series]
        first_date = sorted_dates[0] if sorted_dates else '1970-01-01'

        for tr in matched_trades:
            raw_d = tr.get('date', '')
            if not raw_d or raw_d < first_date:
                continue

            # Buscar fecha de cotización correspondiente o la más próxima posterior
            target_date = raw_d
            if target_date not in date_price_map:
                # Buscar el día hábil más próximo
                cand = [d for d in sorted_dates if d >= raw_d]
                target_date = cand[0] if cand else (sorted_dates[-1] if sorted_dates else raw_d)

            tx_type = tr.get('type', 'buy')
            val = float(tr.get('estimatedValue', 0.0))
            price = date_price_map.get(target_date, 0.0)
            shares = int(val / price) if price > 0 else 0

            if tx_type == 'buy':
                total_bought_usd += val
                buy_count += 1
            else:
                total_sold_usd += val
                sell_count += 1

            transactions.append({
                'date': target_date,
                'insider': f"{tr.get('member')} ({tr.get('party', '')[0]}-{tr.get('state', '')})",
                'position': f"{tr.get('chamber', 'Congreso')} · {tr.get('amountRange', '')}",
                'type': tx_type,
                'shares': shares,
                'value': val,
                'price': price,
                'text': f"{tr.get('description', '')} [Declarado {tr.get('filingDate', '')}]"
            })

        # Mapear eventos a la línea temporal
        date_transactions = {}
        for tx in transactions:
            d = tx['date']
            if d not in date_transactions:
                date_transactions[d] = {'buys': [], 'sells': []}
            if tx['type'] == 'buy':
                date_transactions[d]['buys'].append(tx)
            else:
                date_transactions[d]['sells'].append(tx)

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

        # Ordenar transacciones por fecha descendente
        transactions.sort(key=lambda x: x['date'], reverse=True)

        return {
            'ticker': ticker,
            'currency': currency,
            'sourceName': 'Congreso de EE.UU. (STOCK Act)',
            'summary': {
                'totalBoughtUsd': round(total_bought_usd, 2),
                'totalSoldUsd': round(total_sold_usd, 2),
                'buyCount': buy_count,
                'sellCount': sell_count,
                'netFlowUsd': round(total_bought_usd - total_sold_usd, 2)
            },
            'timeline': timeline,
            'transactions': transactions[:60],
            'retrievedAt': datetime.now(timezone.utc).isoformat()
        }
    except Exception as e:
        return {'error': str(e), 'ticker': ticker}

if __name__ == '__main__':
    t_arg = sys.argv[1] if len(sys.argv) > 1 else 'NVDA'
    period_arg = sys.argv[2] if len(sys.argv) > 2 else '1y'
    res = get_congress_trades(t_arg, period_arg)
    print(json.dumps(res, ensure_ascii=False))