import sys
import unittest
from pathlib import Path
import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'src/lib'))
from market_risk import calculate_risk, adjusted_returns
from fundamental_math import financial_point


def prices(returns, tz='America/New_York'):
    dates = pd.bdate_range('2025-01-01', periods=len(returns) + 1, tz=tz)
    return pd.DataFrame({'Close': np.r_[100, 100 * np.cumprod(1 + returns)]}, index=dates)


class MarketRiskTests(unittest.TestCase):
    def test_known_beta_and_sample_volatility(self):
        r = np.tile([-.01, .005, .02, -.015], 55)
        result = calculate_risk(prices(r * 2), prices(r))
        self.assertAlmostEqual(result['beta'], 2, places=10)
        self.assertAlmostEqual(result['volatility'], np.std(r * 2, ddof=1) * np.sqrt(252) * 100, places=10)
        self.assertEqual(result['betaObservations'], 220)

    def test_negative_and_zero_beta_are_valid(self):
        r = np.tile([-.01, .005, .02, -.015], 55)
        self.assertAlmostEqual(calculate_risk(prices(-r), prices(r))['beta'], -1)
        self.assertEqual(calculate_risk(prices(r * 0), prices(r))['beta'], 0)
        self.assertEqual(calculate_risk(prices(r * 0), prices(r))['volatility'], 0)

    def test_short_history_and_missing_benchmark_are_not_substituted(self):
        r = np.tile([-.01, .01], 30)
        result = calculate_risk(prices(r), pd.DataFrame())
        self.assertIsNone(result['beta'])
        self.assertIsNone(result['volatility'])
        self.assertEqual(result['betaObservations'], 0)

    def test_zero_market_variance_has_no_beta(self):
        r = np.tile([-.01, .01], 110)
        self.assertIsNone(calculate_risk(prices(r), prices(r * 0))['beta'])

    def test_different_timezones_join_on_session_date(self):
        r = np.tile([-.01, .01], 110)
        result = calculate_risk(prices(r, 'Europe/Madrid'), prices(r))
        self.assertAlmostEqual(result['beta'], 1)
        self.assertEqual(result['betaObservations'], 220)

    def test_missing_prices_are_not_forward_filled(self):
        frame = prices(np.array([.01, .02, .03, .04]))
        frame.iloc[2, 0] = np.nan
        self.assertEqual(len(adjusted_returns(frame)), 2)

    def test_flows_allocation_and_current_debt_preserve_scope(self):
        date = pd.Timestamp('2025-12-31')
        fin = pd.DataFrame({date: {'Total Revenue': 100, 'Net Income': 20, 'Diluted Average Shares': 10}})
        cf = pd.DataFrame({date: {'Operating Cash Flow': 40, 'Capital Expenditure': -10,
                                 'Investing Cash Flow': -15, 'Financing Cash Flow': -5,
                                 'Common Stock Dividend Paid': -4, 'Repurchase Of Capital Stock': -6}})
        bs = pd.DataFrame({date: {'Current Debt': 12}})
        result = financial_point(fin, cf, bs, [date], '2025', annualized=True)
        self.assertEqual(result['operatingCashConversion'], 200)
        self.assertEqual(result['cashConversion'], 150)
        self.assertEqual(result['investingCashFlow'], -15)
        self.assertEqual(result['financingCashFlow'], -5)
        self.assertEqual(result['dividendsPaid'], 4)
        self.assertEqual(result['repurchases'], 6)
        self.assertEqual(result['shortTermDebt'], 12)
        self.assertEqual(result['dilutedShares'], 10)
        self.assertIsNone(result['totalDebt'])

    def test_missing_allocation_is_not_zero(self):
        date = pd.Timestamp('2025-12-31')
        result = financial_point(pd.DataFrame(), pd.DataFrame(), pd.DataFrame(), [date], '2025', annualized=True)
        for field in ['dividendsPaid', 'repurchases', 'shortTermDebt', 'investingCashFlow', 'operatingCashConversion']:
            self.assertIsNone(result[field])


if __name__ == '__main__':
    unittest.main()
