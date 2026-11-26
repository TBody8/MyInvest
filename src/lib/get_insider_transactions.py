import sys
import json
import warnings
from pathlib import Path
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf
from insider_data import assemble, number

warnings.simplefilter("ignore")


def get_insider_transactions(raw_ticker, period="1y"):
    ticker = raw_ticker.split("_")[0].strip().upper()
    mapping_file = Path(__file__).with_name("marketSymbols.json")
    symbol = json.loads(mapping_file.read_text()).get(ticker, ticker) if mapping_file.exists() else ticker
    months = {"6m": 6, "1y": 12, "2y": 24}.get(period)
    if months is None:
        return {"error": "Período no válido", "ticker": ticker}
    try:
        now = datetime.now(timezone.utc)
        start = (pd.Timestamp(now.date()) - pd.DateOffset(months=months)).date().isoformat()
        end = now.date().isoformat()
        provider = yf.Ticker(symbol)
        info = provider.info or {}
        # Unadjusted daily closes: split-adjusted prices are not execution prices.
        hist = provider.history(start=start, interval="1d", auto_adjust=False)
        if hist is None or hist.empty:
            return {"error": f"Sin cotizaciones disponibles para {ticker}; no se puede construir el gráfico.", "ticker": ticker}
        prices = [{"date": idx.strftime("%Y-%m-%d"), "close": round(float(row["Close"]), 4)}
                  for idx, row in hist.iterrows() if number(row["Close"]) is not None and idx.strftime("%Y-%m-%d") <= end]
        frame = provider.insider_transactions
        records = []
        if frame is not None:
            for _, row in frame.iterrows():
                if pd.isnull(row.get("Start Date")):
                    continue
                records.append({
                    "date": pd.to_datetime(row["Start Date"]).strftime("%Y-%m-%d"),
                    "insider": None if pd.isnull(row.get("Insider")) else str(row.get("Insider")),
                    "position": None if pd.isnull(row.get("Position")) else str(row.get("Position")),
                    "shares": row.get("Shares"), "value": row.get("Value"),
                    "text": str(row.get("Text", "")), "transaction": str(row.get("Transaction", "")),
                })
        data = assemble(records, prices, start, end)
        dates = sorted(record["date"] for record in records)
        coverage = {
            "status": "partial" if records else "unavailable",
            "provider": "Yahoo Finance vía yfinance",
            "verifiedFilings": False, "requestedStart": start, "requestedEnd": end,
            "earliestReturned": dates[0] if dates else None, "latestReturned": dates[-1] if dates else None,
            "returnedRows": len(records),
            "sources": [
                {"label": "Consultar registros en Yahoo Finance", "url": f"https://finance.yahoo.com/quote/{symbol}/insider-transactions/"},
                {"label": "Buscar declaraciones originales en SEC EDGAR", "url": "https://www.sec.gov/edgar/search/"},
            ],
            "message": (
                "Cobertura parcial de Yahoo Finance; no es una consulta directa ni exhaustiva de SEC Form 4. "
                "Cambiar el período no amplía necesariamente los registros que entrega el proveedor. "
                "La clasificación se infiere de sus descripciones; una venta no explica su motivo."
                if records else
                "El proveedor no ha entregado operaciones. No permite concluir que no existan declaraciones."
            ),
        }
        # Do not label foreign provider amounts as USD without verification.
        currency = info.get("currency") or None
        if currency != "USD":
            coverage["message"] += " La moneda de los importes de operaciones no está verificada."
        if data["summary"]["missingValueCount"]:
            coverage["message"] += " Los totales suman solo importes conocidos; hay operaciones sin importe."
        return {
            **data, "ticker": ticker, "currency": currency, "transactionCurrency": "USD" if currency == "USD" else None,
            "sourceName": "Yahoo Finance (datos de insiders)", "coverage": coverage,
            "summary": data["summary"] if records else None,
            "retrievedAt": now.isoformat(),
        }
    except Exception:
        return {"error": "No se pudieron consultar las operaciones del proveedor. No equivale a ausencia de operaciones.", "ticker": ticker}


if __name__ == "__main__":
    print(json.dumps(get_insider_transactions(sys.argv[1] if len(sys.argv) > 1 else "NVDA",
                                             sys.argv[2] if len(sys.argv) > 2 else "1y"), ensure_ascii=False, allow_nan=False))
