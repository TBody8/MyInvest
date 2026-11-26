"""Normalize disclosure event versions without inventing sizes or holdings."""
import re
from datetime import date, datetime, timezone
from urllib.parse import urlparse
from congress_snapshot import utc
from insider_data import assemble, number


def day(value):
    if isinstance(value, (date, datetime)):
        return value.isoformat()[:10]
    return date.fromisoformat(str(value)[:10]).isoformat()


def official_url(url, chamber, doc_id):
    parsed = urlparse(url)
    if parsed.scheme != "https" or parsed.query or parsed.fragment:
        return False
    if chamber == "house":
        return (parsed.netloc == "disclosures-clerk.house.gov"
                and re.fullmatch(rf"/public_disc/ptr-pdfs/20\d{{2}}/{re.escape(doc_id)}\.pdf", parsed.path) is not None)
    return (chamber == "senate" and parsed.netloc == "efdsearch.senate.gov"
            and re.fullmatch(rf"/search/view/(ptr|paper)/{re.escape(doc_id)}/?", parsed.path, re.I) is not None)


def instrument(row):
    code = str(row.get("assetTypeCode") or "").upper()
    label = str(row.get("assetTypeLabel") or "").lower()
    if code in ("OP", "SO") or "option" in label:
        return "option"
    if code in ("ST", "CS", "EF") or label in ("stock", "stocks", "etf", "stocks (including adrs)"):
        return "stock"
    # No missing asset type is silently promoted to common stock.
    return "unspecified"


def bounds(transactions):
    if not transactions:
        return {"min": None, "max": None}
    if any(tx.get("amountLow") is None for tx in transactions):
        return {"min": None, "max": None}
    return {"min": sum(tx["amountLow"] for tx in transactions),
            "max": None if any(tx.get("amountHigh") is None for tx in transactions)
            else sum(tx["amountHigh"] for tx in transactions)}


def normalize_events(events, filings, ticker, start, end, prices, now=None):
    now = now or datetime.now(timezone.utc)
    docs = {(str(row["chamber"]).lower(), str(row["docId"]).lower()): row for row in filings}
    records, versions, undated = [], {}, []
    for event in events:
        if str(event.get("ticker") or "").upper() != ticker:
            continue
        # Schema/date defects in matching records are errors, not fake zeros.
        if utc(event["availableAt"]) > now:
            continue
        if event.get("supersededAt") is not None and utc(event["supersededAt"]) <= now:
            continue
        if event["transactionDate"] is None:
            if not official_url(event["sourceUrl"], event["chamber"], str(event["sourceDocId"])):
                raise ValueError("Registro sin fecha ni origen válido")
            # A missing transaction date cannot establish that an older report
            # belongs to the selected period.
            filing = docs.get((event["chamber"], str(event["sourceDocId"]).lower()))
            if filing and filing.get("filingDate") and start <= day(filing["filingDate"]) <= end:
                undated.append({"insider": event.get("displayName") or "No informado", "sourceUrl": event["sourceUrl"]})
            continue
        actual = day(event["transactionDate"])
        if not start <= actual <= end:
            continue
        key = event["eventId"]
        if key in versions:
            if versions[key] != event:
                raise ValueError("Versiones activas contradictorias")
            continue
        versions[key] = event
        chamber, doc_id = event["chamber"], str(event["sourceDocId"])
        filing = docs.get((chamber, doc_id.lower()))
        if (not filing or filing["extractionStatus"] != "ok"
                or not official_url(event["sourceUrl"], chamber, doc_id)):
            raise ValueError("Operación sin declaración de origen válida")
        filing_date = day(filing["filingDate"])
        if filing_date > end or utc(filing["availableAt"]) > now:
            continue
        low, high = number(event.get("amountLow")), number(event.get("amountHigh"))
        if high is not None and (low is None or high < low):
            raise ValueError("Rango declarado incoherente")
        action = event["action"]
        if action not in ("purchase", "sale", "exchange"):
            raise ValueError("Tipo de declaración no compatible")
        kind = instrument(event)
        side = {"purchase": "buy", "sale": "sell", "exchange": "other"}[action]
        records.append({
            "date": actual, "insider": event.get("displayName") or
                f'{event.get("filerFirst", "")} {event.get("filerLast", "")}'.strip(),
            "position": "Cámara de Representantes" if chamber == "house" else "Senado",
            "text": str(event.get("assetDescription") or ""),
            "side": side if kind == "stock" else "option" if kind == "option" else "other",
            "sourceRecordId": key, "owner": event.get("owner") or "not_indicated", "chamber": chamber,
            "filingDate": filing_date, "availableAt": utc(event["availableAt"]).isoformat(),
            "sourceUrl": event["sourceUrl"], "sourceDocId": doc_id, "version": event["version"],
            "amountLow": low, "amountHigh": high, "instrumentType": kind,
            "declaredAction": action, "partialSale": bool(event.get("partialSale")),
        })
    data = assemble(records, prices, start, end, classification="congress-disclosure")
    data["undatedRecords"] = undated
    buys = [tx for tx in data["transactions"] if tx["type"] == "buy"]
    sells = [tx for tx in data["transactions"] if tx["type"] == "sell"]
    bought, sold = bounds(buys), bounds(sells)
    data["summary"].update({
        "totalBoughtUsd": None, "totalSoldUsd": None, "netFlowUsd": None,
        "missingValueCount": sum(tx.get("amountLow") is None for tx in buys + sells),
        "boughtRange": bought, "soldRange": sold,
        "netRange": {
            "min": bought["min"] - sold["max"] if bought["min"] is not None and sold["max"] is not None else None,
            "max": bought["max"] - sold["min"] if bought["max"] is not None and sold["min"] is not None else None,
        },
    })
    for point in data["timeline"]:
        point["buyValue"], point["sellValue"] = None, None
    return data
