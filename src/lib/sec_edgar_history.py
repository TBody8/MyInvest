"""Free SEC EDGAR XBRL quarterly/annual backfill (up to 20 quarters for US/ADR equities).

Never fabricates missing figures; returns an empty DataFrame if the ticker has no
SEC CIK, is non-US without an SEC filing, or if SEC EDGAR is unreachable.
"""
from __future__ import annotations

import json
import os
import tempfile
import time
import urllib.request
from datetime import datetime
import pandas as pd

SEC_HEADERS = {
    "User-Agent": "InversionesGrafico/1.0 (personal-research@localhost)",
    "Accept-Encoding": "gzip, deflate",
    "Accept": "application/json",
}
TICKERS_CACHE = os.path.join(tempfile.gettempdir(), "sec_edgar_company_tickers_v1.json")
TICKERS_TTL_SEC = 7 * 24 * 3600

# Mapping from yfinance statement row names -> prioritized SEC us-gaap / ifrs-full tags
FIN_TAG_MAP = {
    "Total Revenue": [
        "RevenueFromContractWithCustomerExcludingAssessedTax",
        "Revenues",
        "SalesRevenueNet",
        "RevenueFromContractWithCustomerIncludingAssessedTax",
        "Revenue",
    ],
    "Gross Profit": ["GrossProfit"],
    "Operating Income": ["OperatingIncomeLoss", "ProfitLossFromOperatingActivities"],
    "Net Income": ["NetIncomeLoss", "ProfitLoss"],
    "Diluted EPS": ["EarningsPerShareDiluted", "DilutedEarningsLossPerShare"],
    "Basic EPS": ["EarningsPerShareBasic", "BasicEarningsLossPerShare"],
    "Diluted Average Shares": [
        "WeightedAverageNumberOfDilutedSharesOutstanding",
        "AdjustedWeightedAverageShares",
    ],
    "Basic Average Shares": [
        "WeightedAverageNumberOfSharesOutstandingBasic",
    ],
    "Tax Provision": ["IncomeTaxExpenseBenefit", "IncomeTaxExpenseContinuingOperations"],
    "Pretax Income": [
        "IncomeLossFromContinuingOperationsBeforeIncomeTaxesExtraordinaryItemsNoncontrollingInterest",
        "IncomeLossFromContinuingOperationsBeforeIncomeTaxesMinorityInterestAndIncomeLossFromEquityMethodInvestments",
        "ProfitLossBeforeTax",
    ],
    "Interest Expense": [
        "InterestExpense",
        "InterestExpenseDebt",
        "InterestAndDebtExpense",
    ],
    "Reconciled Depreciation": [
        "DepreciationDepletionAndAmortization",
        "DepreciationAndAmortization",
        "Depreciation",
    ],
}

CF_TAG_MAP = {
    "Operating Cash Flow": [
        "NetCashProvidedByUsedInOperatingActivities",
        "CashFlowsFromUsedInOperatingActivities",
    ],
    "Capital Expenditure": [
        "PaymentsToAcquirePropertyPlantAndEquipment",
        "PaymentsToAcquireProductiveAssets",
        "PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities",
    ],
    "Investing Cash Flow": [
        "NetCashProvidedByUsedInInvestingActivities",
        "CashFlowsFromUsedInInvestingActivities",
    ],
    "Financing Cash Flow": [
        "NetCashProvidedByUsedInFinancingActivities",
        "CashFlowsFromUsedInFinancingActivities",
    ],
    "Common Stock Dividend Paid": [
        "PaymentsOfDividendsCommonStock",
        "PaymentsOfDividends",
        "DividendsPaidClassifiedAsFinancingActivities",
    ],
    "Repurchase Of Capital Stock": [
        "PaymentsForRepurchaseOfCommonStock",
        "PaymentsForRepurchaseOfEquity",
    ],
}

BS_TAG_MAP = {
    "Cash Cash Equivalents And Short Term Investments": [
        "CashCashEquivalentsAndShortTermInvestments",
    ],
    "Cash And Cash Equivalents": [
        "CashAndCashEquivalentsAtCarryingValue",
        "CashAndCashEquivalents",
    ],
    "Short Term Investments": [
        "MarketableSecuritiesCurrent",
        "ShortTermInvestments",
        "AvailableForSaleSecuritiesDebtSecuritiesCurrent",
    ],
    "Total Debt": [
        "DebtAndCapitalLeaseObligations",
        "LongTermDebt",
    ],
    "Long Term Debt Noncurrent": [
        "LongTermDebtNoncurrent",
    ],
    "Current Debt": [
        "LongTermDebtCurrent",
        "ShortTermBorrowings",
        "DebtCurrent",
    ],
    "Stockholders Equity": [
        "StockholdersEquity",
        "StockholdersEquityIncludingPortionAttributableToNoncontrollingInterest",
        "Equity",
    ],
    "Current Assets": ["AssetsCurrent", "CurrentAssets"],
    "Current Liabilities": ["LiabilitiesCurrent", "CurrentLiabilities"],
    "Receivables": [
        "AccountsReceivableNetCurrent",
        "AccountsAndOtherReceivablesNetCurrent",
        "TradeAndOtherCurrentReceivables",
    ],
    "Inventory": ["InventoryNet", "Inventories"],
    "Ordinary Shares Number": ["CommonStockSharesOutstanding"],
}


def _fetch_json(url: str, timeout: float = 8.0) -> dict | None:
    req = urllib.request.Request(url, headers=SEC_HEADERS)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            if resp.headers.get("Content-Encoding") == "gzip":
                import gzip
                raw = gzip.decompress(raw)
            return json.loads(raw.decode("utf-8"))
    except Exception:
        return None


def _lookup_cik(symbol: str) -> str | None:
    clean = symbol.strip().upper()
    if "." in clean:
        return None
    mapping = None
    if os.path.exists(TICKERS_CACHE) and (time.time() - os.path.getmtime(TICKERS_CACHE)) < TICKERS_TTL_SEC:
        try:
            with open(TICKERS_CACHE, "r", encoding="utf-8") as fh:
                mapping = json.load(fh)
        except Exception:
            mapping = None
    if mapping is None:
        raw = _fetch_json("https://www.sec.gov/files/company_tickers.json", timeout=8.0)
        if not isinstance(raw, dict):
            return None
        mapping = {}
        for item in raw.values():
            t = str(item.get("ticker", "")).upper()
            cik = item.get("cik_str")
            if t and cik is not None:
                mapping[t] = f"{int(cik):010d}"
        try:
            with open(TICKERS_CACHE, "w", encoding="utf-8") as fh:
                json.dump(mapping, fh)
        except Exception:
            pass
    return mapping.get(clean) or mapping.get(clean.replace("-", "."))


def _extract_tag_series(
    facts: dict,
    tags: list[str],
    quarterly: bool,
    instant: bool = False,
    financial_currency: str | None = None,
) -> dict[pd.Timestamp, float]:
    """Extract dated observations for the first matching tag in us-gaap or ifrs-full."""
    out: dict[pd.Timestamp, float] = {}
    taxonomies = [facts.get("us-gaap") or {}, facts.get("ifrs-full") or {}]
    target_cur = (financial_currency or "USD").upper()
    for tag in tags:
        found_any = False
        for tax in taxonomies:
            node = tax.get(tag)
            if not isinstance(node, dict):
                continue
            units = node.get("units") or {}
            # Match exact financial currency (or shares / per-share) so non-USD ADRs never mix USD facts
            unit_key = None
            if target_cur in units:
                unit_key = target_cur
            elif f"{target_cur}/shares" in units:
                unit_key = f"{target_cur}/shares"
            elif "shares" in units:
                unit_key = "shares"
            elif financial_currency is None and units:
                unit_key = next(iter(units.keys()), None)
            if not unit_key:
                continue
            entries = units.get(unit_key) or []
            # Keep latest filed entry for each period end date
            best: dict[pd.Timestamp, tuple[str, float]] = {}
            for e in entries:
                form = str(e.get("form") or "")
                end_s = e.get("end")
                val = e.get("val")
                filed = str(e.get("filed") or "")
                if not end_s or val is None:
                    continue
                if quarterly and form not in ("10-Q", "10-K", "20-F", "6-K"):
                    continue
                if not quarterly and form not in ("10-K", "20-F"):
                    continue
                try:
                    end_dt = pd.Timestamp(end_s)
                    fval = float(val)
                except Exception:
                    continue
                if not instant:
                    start_s = e.get("start")
                    if not start_s:
                        continue
                    try:
                        days = (end_dt - pd.Timestamp(start_s)).days
                    except Exception:
                        continue
                    if quarterly:
                        # Single-quarter duration (~75-105 days)
                        if not (65 <= days <= 115):
                            continue
                    else:
                        # Full-year duration (~340-385 days)
                        if not (330 <= days <= 395):
                            continue
                prev = best.get(end_dt)
                if prev is None or filed >= prev[0]:
                    best[end_dt] = (filed, fval)
            if best:
                for dt, (_, v) in best.items():
                    if dt not in out:
                        out[dt] = v
                break
    return out


def _build_frame(
    facts: dict,
    tag_map: dict[str, list[str]],
    quarterly: bool,
    instant: bool,
    negate_keys: set[str] | None = None,
    financial_currency: str | None = None,
) -> pd.DataFrame:
    rows: dict[str, dict[pd.Timestamp, float]] = {}
    negate_keys = negate_keys or set()
    for row_name, tags in tag_map.items():
        series = _extract_tag_series(
            facts,
            tags,
            quarterly=quarterly,
            instant=instant,
            financial_currency=financial_currency,
        )
        if series:
            if row_name in negate_keys:
                series = {k: -abs(v) for k, v in series.items()}
            rows[row_name] = series
    if not rows:
        return pd.DataFrame()
    df = pd.DataFrame(rows).T
    df = df.reindex(sorted(df.columns), axis=1)
    # Keep last 20 quarters or last 8 annual periods
    limit = 20 if quarterly else 8
    if len(df.columns) > limit:
        df = df.iloc[:, -limit:]
    return df


def merge_statement_frames(yahoo_df: pd.DataFrame | None, sec_df: pd.DataFrame | None, max_cols: int = 20) -> pd.DataFrame:
    """Merge SEC EDGAR historical columns with Yahoo Finance columns (Yahoo wins on overlapping dates within 15 days)."""
    y_ok = yahoo_df is not None and not yahoo_df.empty
    s_ok = sec_df is not None and not sec_df.empty
    if not y_ok and not s_ok:
        return pd.DataFrame()
    if not s_ok:
        return yahoo_df
    if not y_ok:
        return sec_df.iloc[:, -max_cols:]

    y_cols = [pd.Timestamp(c).tz_localize(None) for c in yahoo_df.columns]
    y_norm = yahoo_df.copy()
    y_norm.columns = y_cols

    keep_sec_cols = []
    for sc in sec_df.columns:
        sc_naive = pd.Timestamp(sc).tz_localize(None)
        overlapping_y = [yc for yc in y_cols if abs((sc_naive - yc).days) <= 20]
        if not overlapping_y:
            keep_sec_cols.append(sc)
        else:
            # Backfill ONLY missing rows (e.g. Diluted Average Shares / Diluted EPS) on overlapping Yahoo dates
            yc = min(overlapping_y, key=lambda d: abs((sc_naive - d).days))
            for row_name in sec_df.index:
                val = sec_df.loc[row_name, sc]
                if pd.isna(val):
                    continue
                if row_name not in y_norm.index or pd.isna(y_norm.loc[row_name, yc]):
                    y_norm.loc[row_name, yc] = val

    if not keep_sec_cols:
        return y_norm

    sec_part = sec_df[keep_sec_cols].copy()
    sec_part.columns = [pd.Timestamp(c).tz_localize(None) for c in sec_part.columns]
    merged = pd.concat([sec_part, y_norm], axis=1)
    merged = merged.reindex(sorted(merged.columns), axis=1)
    if len(merged.columns) > max_cols:
        merged = merged.iloc[:, -max_cols:]
    return merged


def fetch_sec_statements(
    symbol: str,
    quarterly: bool,
    financial_currency: str | None = None,
) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame] | None:
    """Return (fin_df, cf_df, bs_df) from SEC EDGAR or None if unavailable."""
    cik = _lookup_cik(symbol)
    if not cik:
        return None
    payload = _fetch_json(f"https://data.sec.gov/api/xbrl/companyfacts/CIK{cik}.json", timeout=9.0)
    if not isinstance(payload, dict) or "facts" not in payload:
        return None
    facts = payload["facts"]
    fin = _build_frame(facts, FIN_TAG_MAP, quarterly=quarterly, instant=False, financial_currency=financial_currency)
    if fin.empty or "Total Revenue" not in fin.index:
        return None
    # Derive EBITDA only when BOTH Operating Income and Depreciation exist (never fabricate with fill_value=0)
    if "Operating Income" in fin.index and "Reconciled Depreciation" in fin.index:
        fin.loc["EBITDA"] = fin.loc["Operating Income"] + fin.loc["Reconciled Depreciation"]
    cf = _build_frame(
        facts,
        CF_TAG_MAP,
        quarterly=quarterly,
        instant=False,
        negate_keys={"Capital Expenditure", "Common Stock Dividend Paid", "Repurchase Of Capital Stock"},
        financial_currency=financial_currency,
    )
    bs = _build_frame(facts, BS_TAG_MAP, quarterly=quarterly, instant=True, financial_currency=financial_currency)
    if not bs.empty:
        # Derive Cash+STI when combined tag is missing on a column (prevents $20B-$52B cliff vs Yahoo)
        if "Cash And Cash Equivalents" in bs.index and "Short Term Investments" in bs.index:
            combined_cash = bs.loc["Cash And Cash Equivalents"] + bs.loc["Short Term Investments"].fillna(0)
            if "Cash Cash Equivalents And Short Term Investments" in bs.index:
                bs.loc["Cash Cash Equivalents And Short Term Investments"] = bs.loc[
                    "Cash Cash Equivalents And Short Term Investments"
                ].combine_first(combined_cash)
            else:
                bs.loc["Cash Cash Equivalents And Short Term Investments"] = combined_cash
        # Only add Current Debt to LongTermDebtNoncurrent (never double-count LongTermDebt which already includes current)
        if "Long Term Debt Noncurrent" in bs.index:
            lt_plus_cur = bs.loc["Long Term Debt Noncurrent"] + (
                bs.loc["Current Debt"].fillna(0) if "Current Debt" in bs.index else 0
            )
            if "Total Debt" in bs.index:
                bs.loc["Total Debt"] = bs.loc["Total Debt"].combine_first(lt_plus_cur)
            else:
                bs.loc["Total Debt"] = lt_plus_cur
    return fin, cf, bs
