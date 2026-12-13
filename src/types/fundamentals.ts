export type FundamentalPeriodType = "annual" | "quarterly" | "ttm";

export type FundamentalSubmenuTab =
  | "summary"
  | "business"
  | "strength"
  | "valuation"
  | "thesis";

export interface EtfProfile {
  fundFamily?: string | null;
  category?: string | null;
  expenseRatio?: number | null; // % anual (ej. 0.20)
  totalAssets?: number | null;
  yieldPct?: number | null; // % dividendo/distribución
  ytdReturnPct?: number | null;
  threeYearReturnPct?: number | null;
  fiveYearReturnPct?: number | null;
}

export interface CompanyProfile {
  ticker: string;
  symbol: string;
  name: string;
  quoteType?: string | null;
  etfProfile?: EtfProfile | null;
  sector: string;
  industry: string;
  country?: string | null;
  website?: string | null;
  currency: string;
  financialCurrency?: string | null;
  currentPrice?: number | null;
  changePercent?: number | null;
  marketCap?: number | null;
  enterpriseValue?: number | null;
  nextEarningsDate?: string | null;
  nextEarningsEstimated?: boolean;
  logoUrl: string;
  businessDescription?: string | null;
}

export interface FundamentalHistoryPoint {
  period: string;
  date: string;
  isForecast: boolean;
  // Crecimiento
  revenue?: number | null;
  grossProfit?: number | null;
  ebitda?: number | null;
  operatingIncome?: number | null;
  netIncome?: number | null;
  eps?: number | null;
  revenueYoY?: number | null;
  netIncomeYoY?: number | null;
  epsYoY?: number | null;
  // Márgenes (%)
  grossMargin?: number | null;
  ebitdaMargin?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  fcfMargin?: number | null;
  roe?: number | null;
  roic?: number | null;
  // Caja y CapEx
  operatingCashFlow?: number | null;
  capex?: number | null;
  freeCashFlow?: number | null;
  fcfPerShare?: number | null;
  cashConversion?: number | null;
  capexCoverage?: number | null;
  // Balance y Solvencia
  cashAndEquivalents?: number | null;
  totalDebt?: number | null;
  netDebt?: number | null;
  netDebtToEbitda?: number | null;
  debtToEquity?: number | null;
  currentRatio?: number | null;
  quickRatio?: number | null;
  interestCoverage?: number | null;
  operatingCashConversion?: number | null;
  investingCashFlow?: number | null;
  financingCashFlow?: number | null;
  dividendsPaid?: number | null;
  repurchases?: number | null;
  dilutedShares?: number | null;
  shortTermDebt?: number | null;
}

export interface FundamentalForecastPoint {
  period: string;
  label: string;
  code: string;
  isForecast: boolean;
  revenue?: number | null;
  revenueYoY?: number | null;
  revenueLow?: number | null;
  revenueHigh?: number | null;
  eps?: number | null;
  epsYoY?: number | null;
  netIncome?: number | null;
  netMargin?: number | null;
  numberOfAnalysts?: number | null;
}

export interface HistoricalMultiplesPoint {
  period: string;
  trailingPE?: number | null;
  forwardPE?: number | null;
  priceToSales?: number | null;
  enterpriseToEbitda?: number | null;
  enterpriseToRevenue?: number | null;
}

export interface ValuationSummary {
  trailingPE?: number | null;
  forwardPE?: number | null;
  pegRatio?: number | null;
  priceToSales?: number | null;
  enterpriseToEbitda?: number | null;
  enterpriseToRevenue?: number | null;
  priceToBook?: number | null;
  dividendYield?: number | null;
  beta?: number | null;
  targetMeanPrice?: number | null;
  targetHighPrice?: number | null;
  targetLowPrice?: number | null;
  recommendationKey?: string | null;
  numberOfAnalystOpinions?: number | null;
}

export interface HistoricalMedians {
  grossMargin?: number | null;
  ebitdaMargin?: number | null;
  operatingMargin?: number | null;
  netMargin?: number | null;
  fcfMargin?: number | null;
  roe?: number | null;
  roic?: number | null;
  cashConversion?: number | null;
  capexCoverage?: number | null;
  currentRatio?: number | null;
  netDebtToEbitda?: number | null;
}

export interface CompanyFundamentalsData {
  contentVersion?: string;
  cacheStale?: boolean;
  retrievedAt?: string;
  source?: string;
  profile: CompanyProfile;
  periodType: FundamentalPeriodType;
  history: FundamentalHistoryPoint[];
  forecasts: FundamentalForecastPoint[];
  medians: HistoricalMedians;
  valuation: ValuationSummary;
  historicalMultiples: HistoricalMultiplesPoint[];
  error?: string;
}

export interface MarketRisk {
  volatility: number | null;
  beta: number | null;
  benchmark: string;
  observations: number;
  betaObservations: number;
  start: string | null;
  end: string | null;
  betaStart: string | null;
  betaEnd: string | null;
  retrievedAt: string;
  source: string;
}

export interface AnalystConsensusPoint {
  date: string;
  price: number;
  targetPrice: number | null;
}

export interface AnalystConsensusData {
  ticker: string;
  symbol: string;
  currency: string;
  currentPrice: number | null;
  targetMeanPrice: number | null;
  targetHighPrice: number | null;
  targetLowPrice: number | null;
  upsidePct: number | null;
  numberOfAnalysts: number | null;
  consensusScore: number | null;
  consensusLabel: string;
  recommendationKey: string;
  distribution: {
    strongBuy: number;
    buy: number;
    hold: number;
    sell: number;
    strongSell: number;
  };
  distributionTotal: number;
  series: AnalystConsensusPoint[];
  targetHistoryMethodology: string;
  hasHistoricalTargets: boolean;
  updatedAt: string;
  retrievedAt: string;
  source: string;
}

export interface IndustryPeerRow {
  ticker: string;
  name: string;
  date: string;
  currency: string;
  consensusScore?: number | null;
  analystCount?: number | null;
  upsidePct?: number | null;
  peg1Y?: number | null;
  forwardPE?: number | null;
  valuationTag?: string | null;
  roe?: number | null;
  operatingMargin?: number | null;
  ocfToNetIncome?: number | null;
}
