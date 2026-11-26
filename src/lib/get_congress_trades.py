"""Congress records from a checksummed public snapshot, not a curated sample."""
import json
import sys
from datetime import datetime, timezone
import pandas as pd
import yfinance as yf
from congress_snapshot import DATASET, load_snapshot, read_table, utc
from congress_data import normalize_events
from insider_data import number

SOURCES = [
    {"label": "Dataset y metodología", "url": f"https://huggingface.co/datasets/{DATASET}"},
    {"label": "Restricciones de uso de los datos", "url": f"https://huggingface.co/datasets/{DATASET}/blob/main/LICENSE_DATA.md"},
]


def get_congress_trades(raw_ticker, period="1y"):
    ticker = raw_ticker.strip().upper()
    now = datetime.now(timezone.utc)
    if period not in ("6m", "1y", "2y"):
        return {"error": "Período no válido", "ticker": ticker}
    start = (pd.Timestamp(now.date()) - pd.DateOffset(months={"6m": 6, "1y": 12, "2y": 24}[period])).date().isoformat()
    end = now.date().isoformat()
    try:
        snapshot = load_snapshot(now=now)
        events = read_table(snapshot, "political_trade_events")
        filings = read_table(snapshot, "political_filings")
        prices, currency, price_error = [], None, False
        try:
            provider = yf.Ticker(ticker)
            currency = (provider.info or {}).get("currency")
            history = provider.history(start=start, interval="1d", auto_adjust=False)
            if history is not None:
                prices = [{"date": idx.strftime("%Y-%m-%d"), "close": round(float(row["Close"]), 4)}
                          for idx, row in history.iterrows()
                          if number(row["Close"]) is not None and idx.strftime("%Y-%m-%d") <= end]
            price_error = not bool(prices)
        except Exception:
            price_error = True
        data = normalize_events(events, filings, ticker, start, end, prices, now)
        manifest = snapshot["manifest"]
        age = max(0, (now - min(utc(manifest["generatedAt"]), utc(manifest["lastSourceCheckAt"]))).total_seconds() / 3600)
        stale = age > 72 or snapshot["refreshFailed"]
        message = ("Declaraciones de Cámara y Senado extraídas por congressional-disclosures (tercero, OCR/modelos). "
                   "Cada registro enlaza a su documento oficial; no es una verificación manual de todas las declaraciones. "
                   "El gráfico y sus contadores incluyen solo acciones/fondos identificados; las opciones y otros activos permanecen en el historial. "
                   "Los importes son rangos declarados, no tamaños exactos. La ausencia de un ticker en el dataset no prueba ausencia de operaciones.")
        if stale:
            message += " ATENCIÓN: copia antigua o actualización fallida; no representa necesariamente las últimas declaraciones."
        if price_error:
            message += " Cotización no disponible: se conserva el historial de declaraciones."
        return {
            **data, "ticker": ticker, "currency": currency, "transactionCurrency": "USD",
            "sourceName": "Congreso: congressional-disclosures / Hugging Face",
            "coverage": {
                "status": "partial", "provider": "congressional-disclosures (Austin Starks/NexusTrade)",
                "verifiedFilings": False, "sourceDocumentsLinked": True,
                "message": message, "sources": SOURCES, "snapshotGeneratedAt": manifest["generatedAt"],
                "sourceCheckedAt": manifest["lastSourceCheckAt"], "snapshotRevision": snapshot["revision"],
                "stale": stale, "refreshFailed": snapshot["refreshFailed"], "priceUnavailable": price_error,
                "failedFilings": manifest["totals"]["failedFilings"],
                "latestHouseFiling": manifest["freshness"]["byChamber"]["house"]["filingDate"],
                "latestSenateFiling": manifest["freshness"]["byChamber"]["senate"]["filingDate"],
                "requestedStart": start, "requestedEnd": end,
                "returnedRows": len(data["transactions"]),
            }, "retrievedAt": now.isoformat(),
        }
    except Exception:
        return {
            "ticker": ticker, "currency": None, "transactionCurrency": None,
            "coverage": {"status": "unavailable", "provider": "congressional-disclosures",
                         "verifiedFilings": False, "sources": SOURCES,
                         "message": "No se ha podido cargar o validar el snapshot del Congreso. "
                                    "No equivale a cero operaciones; reintenta la consulta."},
            "summary": None, "timeline": [], "transactions": [], "retrievedAt": now.isoformat(),
        }


if __name__ == "__main__":
    print(json.dumps(get_congress_trades(sys.argv[1] if len(sys.argv) > 1 else "",
                                        sys.argv[2] if len(sys.argv) > 2 else "1y"), ensure_ascii=False, allow_nan=False))
