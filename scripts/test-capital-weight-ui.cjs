const assert = require("node:assert/strict");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: false });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    let changingPrice = 900;
    await page.route("**/api/portfolio?*", route => {
      const positions = [
        { ticker: "IUSQ", name: "ETF suelo", broker: "T212", totalCost: 300, quantity: 3,
          averagePrice: 100, currentPrice: changingPrice / 3, currentValue: changingPrice,
          weightPct: changingPrice / (changingPrice + 50) * 100, capitalWeightPct: 30, ppl: changingPrice - 300, returnPct: 0 },
        { ticker: "NVDA", name: "Convicción", broker: "T212", totalCost: 100, quantity: 1,
          averagePrice: 100, currentPrice: 50, currentValue: 50,
          weightPct: 50 / (changingPrice + 50) * 100, capitalWeightPct: 10, ppl: -50, returnPct: 0 },
      ];
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({
        accountSummary: { totalValue: changingPrice + 50, totalInvested: 1000, realProfit: changingPrice - 950,
          realProfitPct: 0, dailyChange: { amount: 0, pct: 0 } },
        positions, unpricedPositions: [], chartData: Object.fromEntries(["D", "W", "M", "6M", "Y", "ALL"].map(key => [key, []])),
        metrics: { twr: null, sp500Comparison: null, maxDrawdown: null, maxConcentration: { ticker: "IUSQ", weightPct: 0, isAlert: false } },
        heatmap: [], transactions: [], tradeActivity: [], broker: "all", lastUpdated: new Date().toISOString(),
      }) });
    });
    await page.goto("http://localhost:3000");
    await page.getByRole("button", { name: "Peso aportado" }).waitFor();
    const row = ticker => page.getByRole("row").filter({ has: page.getByRole("button", { name: `Ver detalles de ${ticker}` }) });
    assert.match(await row("IUSQ").innerText(), /30\.0%/);
    assert.match(await row("NVDA").innerText(), /10\.0%/);
    await page.getByRole("button", { name: /Mapa Cartera/ }).click();
    await page.getByRole("button", { name: "Bloques" }).click();
    await page.getByText("CAPITAL TOTAL APORTADO:").waitFor();
    assert.ok(await page.getByText("40% del capital aportado").count() > 0);
    assert.ok(await page.getByText("30.0%").count() > 0);
    await page.getByRole("button", { name: "Visor 2D" }).click();
    assert.ok((await page.locator("main svg text").allTextContents()).includes("30%"),
      "El visor debe usar el peso del capital aportado");
    changingPrice = 150;
    await page.reload();
    await page.getByRole("button", { name: "Peso aportado" }).waitFor();
    assert.match(await row("IUSQ").innerText(), /30\.0%/);
    assert.match(await row("NVDA").innerText(), /10\.0%/);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /Mapa Cartera/ }).click();
    await page.getByRole("button", { name: "Bloques" }).click();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2));
    console.log("PASS: tabla y mapa usan capital aportado; pesos estables al cambiar cotizaciones; móvil sin desbordamiento");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
