import sys
import json
import warnings
from pathlib import Path
import pandas as pd
import yfinance as yf

warnings.simplefilter('ignore')

SUPERINVESTORS_KEYWORDS = {
    'berkshire hathaway': 'Warren Buffett (Berkshire Hathaway)',
    'scion': 'Michael Burry (Scion Asset Management)',
    'duquesne': 'Stanley Druckenmiller (Duquesne Family Office)',
    'bridgewater': 'Ray Dalio (Bridgewater Associates)',
    'appaloosa': 'David Tepper (Appaloosa Management)',
    'pershing square': 'Bill Ackman (Pershing Square)',
    'renaissance technologies': 'Jim Simons (Renaissance Tech)',
    'citadel': 'Ken Griffin (Citadel Advisors)',
    'soros': 'George Soros (Soros Fund Management)',
    'tiger global': 'Chase Coleman (Tiger Global)',
    'himalaya': 'Li Lu (Himalaya Capital)',
    'third point': 'Dan Loeb (Third Point)',
    'elliott': 'Paul Singer (Elliott Management)',
    'baupost': 'Seth Klarman (Baupost Group)',
    'fundsmith': 'Terry Smith (Fundsmith)',
    'point72': 'Steve Cohen (Point72 Asset Management)',
    'greenlight': 'David Einhorn (Greenlight Capital)'
}

def get_institutional_holders(raw_ticker):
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

    try:
        t = yf.Ticker(symbol)
        
        # 1. Porcentajes agregados (major_holders)
        mh = t.major_holders
        inst_pct = None
        insiders_pct = None
        inst_count = None
        
        if mh is not None and not mh.empty:
            for idx, row in mh.iterrows():
                key = str(idx).lower()
                val = row.get('Value') if 'Value' in row else row.iloc[0]
                try:
                    num_val = float(val)
                    if 'institutionspercentheld' in key:
                        inst_pct = round(num_val * 100, 1)
                    elif 'insiderspercentheld' in key:
                        insiders_pct = round(num_val * 100, 1)
                    elif 'institutionscount' in key:
                        inst_count = int(num_val)
                except Exception:
                    continue

        # 2. Mayores tenedores institucionales (t.institutional_holders)
        ih = t.institutional_holders
        top_holders = []
        superinvestors = []
        total_top_shares = 0
        latest_date = None

        if ih is not None and not ih.empty:
            for _, row in ih.iterrows():
                holder_name = str(row.get('Holder', ''))
                if not holder_name:
                    continue
                
                shares = int(row.get('Shares', 0)) if pd.notnull(row.get('Shares')) else 0
                val = float(row.get('Value', 0.0)) if pd.notnull(row.get('Value')) else 0.0
                pct_held = round(float(row.get('pctHeld', 0.0)) * 100, 2) if pd.notnull(row.get('pctHeld')) else 0.0
                
                # Formato fecha
                d_raw = row.get('Date Reported')
                d_str = str(d_raw)[:10] if pd.notnull(d_raw) else ''
                if d_str and not latest_date:
                    latest_date = d_str
                    
                pct_chg = round(float(row.get('pctChange', 0.0)) * 100, 2) if pd.notnull(row.get('pctChange')) else 0.0
                total_top_shares += shares

                # Chequear si es un superinversor famoso
                h_lower = holder_name.lower()
                super_match = None
                for kw, label in SUPERINVESTORS_KEYWORDS.items():
                    if kw in h_lower:
                        super_match = label
                        break

                holder_item = {
                    'holder': holder_name,
                    'shares': shares,
                    'value': val,
                    'pctHeld': pct_held,
                    'dateReported': d_str,
                    'pctChange': pct_chg,
                    'superinvestor': super_match
                }
                top_holders.append(holder_item)
                if super_match:
                    superinvestors.append(holder_item)

        # 3. Fondos mutuos (t.mutualfund_holders)
        mf = t.mutualfund_holders
        mutual_funds = []
        if mf is not None and not mf.empty:
            for _, row in mf.iterrows():
                holder_name = str(row.get('Holder', ''))
                if not holder_name:
                    continue
                shares = int(row.get('Shares', 0)) if pd.notnull(row.get('Shares')) else 0
                val = float(row.get('Value', 0.0)) if pd.notnull(row.get('Value')) else 0.0
                pct_held = round(float(row.get('pctHeld', 0.0)) * 100, 2) if pd.notnull(row.get('pctHeld')) else 0.0
                d_raw = row.get('Date Reported')
                d_str = str(d_raw)[:10] if pd.notnull(d_raw) else ''
                pct_chg = round(float(row.get('pctChange', 0.0)) * 100, 2) if pd.notnull(row.get('pctChange')) else 0.0
                mutual_funds.append({
                    'holder': holder_name,
                    'shares': shares,
                    'value': val,
                    'pctHeld': pct_held,
                    'dateReported': d_str,
                    'pctChange': pct_chg
                })

        # Sumario
        return {
            'status': 'available',
            'source': 'SEC Form 13F / N-PORT',
            'retrievedAt': pd.Timestamp.now(tz='UTC').isoformat(),
            'warnings': [],
            'signals': {
                'date': latest_date or pd.Timestamp.now().strftime('%Y-%m-%d'),
                'institutionalPct': inst_pct,
                'insidersPct': insiders_pct,
                'institutionsCount': inst_count,
                'topTenSharePct': round(sum(h['pctHeld'] for h in top_holders[:10]), 1) if top_holders else None
            },
            'history': [],
            'topHolders': top_holders,
            'mutualFunds': mutual_funds,
            'superinvestors': superinvestors
        }
    except Exception as e:
        return {
            'status': 'unavailable',
            'error': str(e),
            'source': 'SEC Form 13F',
            'retrievedAt': pd.Timestamp.now(tz='UTC').isoformat(),
            'warnings': [str(e)],
            'history': [],
            'topHolders': [],
            'superinvestors': []
        }

if __name__ == '__main__':
    t_arg = sys.argv[1] if len(sys.argv) > 1 else 'AAPL'
    res = get_institutional_holders(t_arg)
    print(json.dumps(res))
