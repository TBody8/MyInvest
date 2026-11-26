"""Provider normalization, not a claim of SEC document verification."""
import math
import re
from bisect import bisect_left
from datetime import date


def number(value):
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else None
    except (TypeError, ValueError):
        return None


def classify(text, transaction=""):
    description = f"{text} {transaction}".lower()
    # Non-market acquisitions must not become voluntary purchases.
    for kind, pattern in [
        ("gift", r"\bgift\b"), ("option", r"\b(option|exercise|conversion)\b"),
        ("grant", r"\b(award|grant|vesting|restricted stock)\b"),
        ("tax", r"\b(tax|withhold|withheld)\b"),
    ]:
        if re.search(pattern, description):
            return kind
    buy = bool(re.search(r"\b(purchase|buy|bought)\b", description))
    sell = bool(re.search(r"\b(sale|sell|sold)\b", description))
    return "buy" if buy and not sell else "sell" if sell and not buy else "other"


def assemble(records, prices, start, end, *, classification="provider-description"):
    """Keep execution date; chartDate is only a visual session anchor.

    Summary/table include every valid in-range record, even if unplottable.
    Never map across an arbitrarily long pricing gap.
    """
    prices = sorted(prices, key=lambda point: point["date"])
    dates = [p["date"] for p in prices]
    transactions, seen = [], set()
    for record in records:
        try:
            actual = date.fromisoformat(record["date"]).isoformat()
        except (ValueError, TypeError, KeyError):
            continue
        if not start <= actual <= end:
            continue
        shares, value = number(record.get("shares")), number(record.get("value"))
        text, raw_type = str(record.get("text", "")), str(record.get("transaction", ""))
        kind = record["side"] if classification == "congress-disclosure" else classify(text, raw_type)
        # Equal date/person/amount does NOT prove equal executions. Only
        # deduplicate if the source supplies a stable record identifier.
        identity = record.get("sourceRecordId")
        if identity is not None:
            if identity in seen:
                continue
            seen.add(identity)
        chart_date = None
        index = bisect_left(dates, actual)
        if index < len(dates) and (date.fromisoformat(dates[index]) - date.fromisoformat(actual)).days <= 4:
            chart_date = dates[index]
        # No next session yet: anchor to preceding session, retaining date.
        elif index == len(dates) and dates and (date.fromisoformat(actual) - date.fromisoformat(dates[-1])).days <= 4:
            chart_date = dates[-1]
        transactions.append({
            "date": actual, "chartDate": chart_date, "insider": record.get("insider") or "No informado",
            "position": record.get("position") or "No informado", "type": kind,
            "shares": shares, "value": value,
            "price": round(value / shares, 6) if shares and value is not None else None,
            "text": text, "classification": classification,
            **({key: record.get(key) for key in (
                "sourceRecordId", "owner", "chamber", "filingDate", "availableAt", "sourceUrl",
                "sourceDocId", "version", "amountLow", "amountHigh", "instrumentType", "declaredAction", "partialSale"
            )} if classification == "congress-disclosure" else {}),
        })
    transactions.sort(key=lambda tx: (tx["date"], tx["insider"]), reverse=True)
    buckets = {}
    for tx in transactions:
        if tx["chartDate"] and tx["type"] in ("buy", "sell"):
            buckets.setdefault(tx["chartDate"], {"buy": [], "sell": []})[tx["type"]].append(tx)
    timeline = []
    for point in prices:
        bucket = buckets.get(point["date"], {"buy": [], "sell": []})
        buys, sells = bucket["buy"], bucket["sell"]
        timeline.append({
            **point, "buyPrice": point["close"] if buys else None, "sellPrice": point["close"] if sells else None,
            "hasBuy": bool(buys), "hasSell": bool(sells), "buyCount": len(buys), "sellCount": len(sells),
            "buyValue": sum(t["value"] or 0 for t in buys), "sellValue": sum(t["value"] or 0 for t in sells),
            "buys": buys, "sells": sells,
        })
    buys = [tx for tx in transactions if tx["type"] == "buy"]
    sells = [tx for tx in transactions if tx["type"] == "sell"]
    bought, sold = sum(tx["value"] or 0 for tx in buys), sum(tx["value"] or 0 for tx in sells)
    return {
        "summary": {"totalBoughtUsd": bought, "totalSoldUsd": sold, "buyCount": len(buys),
                    "sellCount": len(sells), "netFlowUsd": bought - sold,
                    "missingValueCount": sum(tx["value"] is None for tx in buys + sells),
                    "otherCount": len(transactions) - len(buys) - len(sells)},
        "timeline": timeline, "transactions": transactions,
        "unplottedCount": sum(tx["chartDate"] is None for tx in buys + sells),
    }
