"""Disclosure invariants: dates, revisions, ranges and failed refreshes."""
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src" / "lib"))

from congress_data import normalize_events
from congress_snapshot import load_snapshot, read_table, utc

NOW = datetime(2026, 11, 25, tzinfo=timezone.utc)
URL = "https://disclosures-clerk.house.gov/public_disc/ptr-pdfs/2026/12345.pdf"
FILING = {"chamber": "house", "docId": "12345", "filingDate": "2026-10-03",
          "availableAt": "2026-10-04T00:00:00Z", "sourceUrl": URL, "extractionStatus": "ok"}


def event(**changes):
    row = {"ticker": "TEST", "eventId": "house:12345:1", "version": 1,
           "action": "purchase", "chamber": "house", "sourceDocId": "12345",
           "sourceUrl": URL, "transactionDate": "2026-10-01",
           "availableAt": "2026-10-04T00:00:00Z", "supersededAt": None,
           "amountLow": 1001, "amountHigh": 15000, "assetTypeCode": "ST",
           "displayName": "Example Person", "owner": "spouse"}
    row.update(changes)
    return row


def normalize(events, prices=None, now=NOW):
    return normalize_events(events, [FILING], "TEST", "2026-09-01", "2026-11-25",
                            prices or [], now)


class CongressDisclosureTests(unittest.TestCase):
    def test_distinct_buy_sale_and_options_and_range_not_exact(self):
        data = normalize([event(), event(eventId="house:12345:2", action="sale",
                                          amountLow=2001, amountHigh=5000),
                          event(eventId="house:12345:3", assetTypeCode="OP"),
                          event(eventId="house:12345:4", assetTypeCode=None)])
        self.assertEqual((data["summary"]["buyCount"], data["summary"]["sellCount"],
                          data["summary"]["otherCount"]), (1, 1, 2))
        self.assertEqual(data["summary"]["boughtRange"], {"min": 1001.0, "max": 15000.0})
        self.assertEqual(data["summary"]["netRange"], {"min": -3999.0, "max": 12999.0})
        self.assertIsNone(data["transactions"][0]["shares"])
        self.assertIsNone(data["transactions"][0]["price"])
        self.assertIsNone(data["summary"]["netFlowUsd"])
        self.assertTrue(all(tx["sourceUrl"] == URL for tx in data["transactions"]))

    def test_superseded_future_unpublished_and_duplicate_events_excluded(self):
        buy = event()
        data = normalize([buy, buy, event(eventId="old", action="sale",
                                         supersededAt="2026-10-05T00:00:00Z"),
                          event(eventId="not-yet", availableAt="2026-11-26T00:00:00Z")])
        self.assertEqual(data["summary"]["buyCount"], 1)
        self.assertEqual(data["summary"]["sellCount"], 0)
        self.assertIsNone(data["summary"]["soldRange"]["min"])

    def test_conflicting_active_versions_are_not_silently_counted(self):
        with self.assertRaisesRegex(ValueError, "contradictorias"):
            normalize([event(), event(action="sale")])

    def test_unknown_date_is_not_invented(self):
        data = normalize([event(transactionDate=None)])
        self.assertEqual(len(data["transactions"]), 0)
        self.assertEqual(len(data["undatedRecords"]), 1)

    def test_price_gap_keeps_history_without_fabricating_a_point(self):
        data = normalize([event()], [{"date": "2026-10-20", "close": 100}])
        self.assertEqual(data["summary"]["buyCount"], 1)
        self.assertEqual(data["unplottedCount"], 1)

    def test_bad_document_or_range_fails_closed(self):
        for row in [event(sourceUrl="https://example.com/fake.pdf"),
                    event(amountLow=16000, amountHigh=15000)]:
            with self.assertRaises(ValueError):
                normalize([row])

    def test_real_snapshot_counts_cohere_if_available(self):
        # Network-independent smoke check using the local downloaded snapshot.
        with patch("congress_snapshot.download", side_effect=OSError("offline")):
            try:
                snap = load_snapshot()
            except (OSError, ValueError):
                self.skipTest("No cached snapshot")
        rows = read_table(snap, "political_trade_events")
        filings = read_table(snap, "political_filings")
        data = normalize_events(rows, filings, "NVDA", "2025-11-25", "2026-11-25", [], NOW)
        summary = data["summary"]
        self.assertEqual(len(data["transactions"]),
                         summary["buyCount"] + summary["sellCount"] + summary["otherCount"])
        self.assertTrue(all(tx["sourceUrl"].startswith("https://") for tx in data["transactions"]))

    def test_failed_refresh_keeps_valid_cached_copy_but_marks_stale(self):
        with patch("congress_snapshot.download", side_effect=OSError("offline")):
            try:
                snap = load_snapshot()
            except (OSError, ValueError):
                self.skipTest("No cached snapshot")
            later = utc(snap["checkedAt"]).replace(year=utc(snap["checkedAt"]).year + 1)
            recovered = load_snapshot(now=later)
        self.assertEqual(recovered["revision"], snap["revision"])
        self.assertTrue(recovered["refreshFailed"])

    def test_without_snapshot_a_failed_download_does_not_look_like_zero(self):
        with tempfile.TemporaryDirectory() as temp, patch(
            "congress_snapshot.download", side_effect=OSError("offline")
        ):
            with self.assertRaises(OSError):
                load_snapshot(cache_dir=temp)


if __name__ == "__main__":
    unittest.main()
