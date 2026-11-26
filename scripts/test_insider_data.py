import sys
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "lib"))
from insider_data import assemble, classify, number
from get_congress_trades import get_congress_trades
from get_insider_transactions import get_insider_transactions
import pandas as pd
from types import SimpleNamespace
from datetime import datetime, timezone


class InsiderDataTests(unittest.TestCase):
    def setUp(self):
        clock = patch("get_insider_transactions.datetime", wraps=datetime)
        mocked = clock.start()
        mocked.now.return_value = datetime(2026, 11, 25, tzinfo=timezone.utc)
        self.addCleanup(clock.stop)
        self.prices = [
            {"date": "2026-11-20", "close": 100},
            {"date": "2026-11-23", "close": 102},
            {"date": "2026-11-24", "close": 103},
        ]

    def record(self, **changes):
        return {"date": "2026-11-23", "insider": "Test owner", "position": "Director",
                "shares": 1.5, "value": 150, "text": "Purchase at price 100.", **changes}

    def run_records(self, records):
        return assemble(records, self.prices, "2026-11-19", "2026-11-25")

    def test_classification_does_not_turn_compensation_into_buys(self):
        for text, kind in [
            ("Purchase at price 100", "buy"), ("Sale at price 100", "sell"),
            ("Stock Award (Grant)", "grant"), ("Option Exercise", "option"),
            ("Gift of purchased shares", "gift"), ("Shares withheld for tax", "tax"),
            ("Acquisition", "other"), ("buyback policy", "other"), ("Purchase / Sale", "other"),
            ("Option exercise and sale", "option"),
        ]:
            with self.subTest(text=text):
                self.assertEqual(classify(text), kind)

    def test_simultaneous_buys_and_sells_survive(self):
        result = self.run_records([self.record(), self.record(text="Sale at price 100")])
        point = result["timeline"][1]
        self.assertTrue(point["hasBuy"] and point["hasSell"])
        self.assertEqual(point["buyPrice"], point["sellPrice"])
        self.assertEqual(result["summary"]["buyCount"], 1)
        self.assertEqual(result["summary"]["sellCount"], 1)

    def test_weekend_maps_to_session_without_changing_execution_date(self):
        result = self.run_records([self.record(date="2026-11-21")])
        tx = result["transactions"][0]
        self.assertEqual(tx["date"], "2026-11-21")
        self.assertEqual(tx["chartDate"], "2026-11-23")
        self.assertEqual(result["timeline"][1]["buyCount"], 1)

    def test_last_weekend_preserves_date_on_previous_session(self):
        result = assemble([self.record(date="2026-11-22")], self.prices[:1], "2026-11-19", "2026-11-22")
        self.assertEqual(result["transactions"][0]["date"], "2026-11-22")
        self.assertEqual(result["transactions"][0]["chartDate"], "2026-11-20")

    def test_future_and_out_of_period_records_are_not_counted(self):
        result = self.run_records([self.record(date="2026-11-26"), self.record(date="2026-10-01")])
        self.assertEqual(result["transactions"], [])
        self.assertEqual(result["summary"]["buyCount"], 0)

    def test_no_arbitrary_mapping_across_large_price_gaps(self):
        result = assemble([self.record(date="2026-11-01")], self.prices, "2026-10-01", "2026-11-25")
        self.assertEqual(result["unplottedCount"], 1)
        self.assertEqual(result["summary"]["buyCount"], 1)
        self.assertEqual(sum(p["buyCount"] for p in result["timeline"]), 0)

    def test_missing_values_not_invented_from_close(self):
        result = self.run_records([self.record(shares=None, value=float("nan"))])
        tx = result["transactions"][0]
        self.assertIsNone(tx["value"])
        self.assertIsNone(tx["price"])
        self.assertIsNone(tx["shares"])
        self.assertEqual(result["summary"]["missingValueCount"], 1)
        self.assertEqual(number(float("inf")), None)

    def test_fractional_shares_preserved_and_price_derived_only_from_value(self):
        tx = self.run_records([self.record()])["transactions"][0]
        self.assertEqual(tx["shares"], 1.5)
        self.assertEqual(tx["price"], 100)

    def test_duplicates_removed_and_all_rows_retained_past_sixty(self):
        records = [self.record(insider=f"Owner {n}", sourceRecordId=str(n)) for n in range(70)]
        result = self.run_records(records + [records[0]])
        self.assertEqual(len(result["transactions"]), 70)
        self.assertEqual(result["summary"]["buyCount"], 70)
        self.assertEqual(sum(p["buyCount"] for p in result["timeline"]), 70)

    def test_identical_fields_without_source_id_may_be_distinct_executions(self):
        result = self.run_records([self.record(), self.record()])
        self.assertEqual(result["summary"]["buyCount"], 2)

    def test_awards_do_not_affect_buy_sell_totals(self):
        result = self.run_records([self.record(text="Stock Award"), self.record(text="Stock Gift")])
        self.assertEqual(result["summary"]["buyCount"], 0)
        self.assertEqual(result["summary"]["otherCount"], 2)
        self.assertEqual(result["summary"]["totalBoughtUsd"], 0)

    def test_congress_never_reads_unverified_file_or_invents_zero_activity(self):
        with patch.object(Path, "read_text", side_effect=AssertionError("must not read static trades")):
            result = get_congress_trades("NVDA")
        self.assertEqual(result["coverage"]["status"], "unavailable")
        self.assertIsNone(result["summary"])
        self.assertEqual(result["transactions"], [])
        self.assertEqual(len(result["coverage"]["sources"]), 2)

    def provider(self, rows, currency="USD"):
        frame = pd.DataFrame(rows)
        history = pd.DataFrame({"Close": [100, 102]}, index=pd.to_datetime(["2026-11-23", "2026-11-24"]))
        return SimpleNamespace(info={"currency": currency}, insider_transactions=frame, history=lambda **kwargs: history)

    def test_empty_yahoo_data_is_unavailable_not_confirmed_zero(self):
        with patch("get_insider_transactions.yf.Ticker", return_value=self.provider([])):
            result = get_insider_transactions("TEST")
        self.assertEqual(result["coverage"]["status"], "unavailable")
        self.assertIsNone(result["summary"])
        self.assertEqual(result["transactions"], [])

    def test_yahoo_rows_are_partial_and_not_verified_sec(self):
        rows = [{"Start Date": "2026-11-23", "Insider": "Owner", "Position": "Director",
                 "Shares": 1.5, "Value": 150, "Text": "Purchase at price 100"}]
        with patch("get_insider_transactions.yf.Ticker", return_value=self.provider(rows)):
            result = get_insider_transactions("TEST")
        self.assertEqual(result["coverage"]["status"], "partial")
        self.assertFalse(result["coverage"]["verifiedFilings"])
        self.assertEqual(result["summary"]["buyCount"], 1)

    def test_foreign_price_currency_is_not_used_to_label_transaction_amounts(self):
        rows = [{"Start Date": "2026-11-23", "Text": "Sale", "Value": 100, "Shares": 1}]
        with patch("get_insider_transactions.yf.Ticker", return_value=self.provider(rows, "EUR")):
            result = get_insider_transactions("TEST")
        self.assertEqual(result["currency"], "EUR")
        self.assertIsNone(result["transactionCurrency"])

    def test_provider_failure_is_an_error_not_successful_empty(self):
        with patch("get_insider_transactions.yf.Ticker", side_effect=RuntimeError("offline")):
            result = get_insider_transactions("TEST")
        self.assertIn("error", result)
        self.assertNotIn("summary", result)


if __name__ == "__main__":
    unittest.main()
