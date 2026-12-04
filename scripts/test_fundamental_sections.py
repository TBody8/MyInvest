import sys
import unittest
from pathlib import Path
from unittest.mock import patch
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src' / 'lib'))
from get_company_fundamentals import get_company_fundamentals
from get_company_news import parse_news
from get_industry_comparison import metrics, summarize, compare
from types import SimpleNamespace


class SectionsTests(unittest.TestCase):
    def test_docker_copies_python_runtime_dependencies(self):
        root = Path(__file__).resolve().parents[1]
        docker = (root / 'Dockerfile').read_text()
        for filename in ['get_company_fundamentals.py', 'fundamental_math.py',
                          'valuation_measures.py', 'get_company_news.py', 'get_industry_comparison.py', 'marketSymbols.json', 'market_risk.py']:
            self.assertTrue((root / 'src' / 'lib' / filename).is_file())
            if filename.endswith('.py'):
                self.assertTrue(
                    f'COPY src/lib/{filename} ./src/lib/{filename}' in docker
                    or 'COPY src/lib/*.py ./src/lib/' in docker,
                )
            else:
                self.assertIn(f'COPY src/lib/{filename} ./src/lib/{filename}', docker)

    def test_core_does_not_wait_for_estimates_or_historical_valuations(self):
        requested = []
        class CoreTicker:
            info = {'shortName': 'Test', 'financialCurrency': 'USD', 'currency': 'USD'}
            financials = pd.DataFrame()
            cashflow = pd.DataFrame()
            balance_sheet = pd.DataFrame()

            @property
            def revenue_estimate(self):
                requested.append('estimates')
                raise AssertionError('Core must not request estimates')

            def get_valuation_measures(self):
                requested.append('valuation')
                raise AssertionError('Core must not request valuation history')

        with patch('get_company_fundamentals.yf.Ticker', return_value=CoreTicker()):
            result = get_company_fundamentals('AAPL', 'annual', 'core')
        self.assertNotIn('error', result)
        self.assertEqual(result['forecasts'], [])
        self.assertEqual(result['historicalMultiples'], [])
        self.assertEqual(requested, [])

    def test_news_deduplicates_and_rejects_unsafe_links(self):
        xml = """<rss><channel>
          <item><title>Headline</title><link>https://example.com/news</link><pubDate>Tue, 17 Nov 2026 12:00:00 GMT</pubDate></item>
          <item><title>Duplicate</title><link>https://example.com/news</link></item>
          <item><title>Unsafe</title><link>javascript:alert(1)</link></item>
          <item><title>Another</title><link>https://example.com/other</link><pubDate>unknown</pubDate></item>
        </channel></rss>"""
        items = parse_news(xml)
        self.assertEqual(len(items), 2)
        self.assertEqual(items[0]['title'], 'Headline')
        self.assertEqual(items[1]['publishedAt'], None)

    def test_capex_intensity_requires_positive_revenue_and_never_replaces_missing_values(self):
        self.assertEqual(metrics({'capex': 20, 'revenue': 100})['capexToRevenue'], 20)
        self.assertEqual(metrics({'capex': 0, 'revenue': 100})['capexToRevenue'], 0)
        self.assertIsNone(metrics({'capex': 20, 'revenue': 0})['capexToRevenue'])
        self.assertIsNone(metrics({'revenue': 100})['capexToRevenue'])

    def test_peer_median_is_unweighted_and_requires_three_observations_per_metric(self):
        company = {'point': {'grossMargin': 50}}
        peers = [{'metrics': {'grossMargin': n}} for n in [10, 20, 900]]
        rows = {r['key']: r for r in summarize(company, peers)}
        self.assertEqual(rows['grossMargin']['median'], 20)
        self.assertEqual(rows['grossMargin']['count'], 3)
        self.assertIsNone(rows['capexToRevenue']['median'])
        rows = {r['key']: r for r in summarize(company, peers[:2])}
        self.assertIsNone(rows['grossMargin']['median'])

    def test_industry_comparison_excludes_wrong_industry_and_distant_dates(self):
        def ticker(symbol):
            return SimpleNamespace(info={'quoteType': 'EQUITY', 'industryKey': 'chips' if symbol != 'OTHER' else 'software',
                                         'industry': 'Chips', 'sector': 'Technology', 'shortName': symbol, 'financialCurrency': 'USD'})
        def fundamentals(symbol, *args):
            return {'history': [{'date': '2020-12-31' if symbol == 'OLD' else '2025-12-31',
                                 'revenue': 100, 'capex': 10, 'grossMargin': 40, 'operatingMargin': 20}]}
        table = pd.DataFrame(index=['MAIN', 'ONE', 'TWO', 'THREE', 'OTHER', 'OLD'])
        with patch('get_industry_comparison.yf.Ticker', side_effect=ticker), \
             patch('get_industry_comparison.yf.Industry', return_value=SimpleNamespace(top_companies=table)), \
             patch('get_industry_comparison.get_company_fundamentals', side_effect=fundamentals):
            data = compare('MAIN')
        self.assertEqual(data['status'], 'available')
        self.assertEqual([p['ticker'] for p in data['peers']], ['ONE', 'TWO', 'THREE'])
        self.assertEqual(data['excluded'], 2)

    def test_specialized_industries_are_not_given_generic_industrial_benchmarks(self):
        with patch('get_industry_comparison.yf.Ticker', return_value=SimpleNamespace(
                info={'quoteType': 'EQUITY', 'industryKey': 'banks', 'sector': 'Financial Services'})):
            self.assertEqual(compare('BANK')['status'], 'unavailable')


if __name__ == '__main__':
    unittest.main()
