const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const net = require("node:net");
const { spawn, execFileSync } = require("node:child_process");
const { chromium } = require("playwright");

const root = path.resolve(__dirname, "..");
const temp = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-ui-isolated-"));
let server;
let browser;

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = net.createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const port = probe.address().port;
      probe.close(() => resolve(port));
    });
  });
}

function ready(child) {
  return new Promise((resolve, reject) => {
    let output = "";
    const timeout = setTimeout(() => reject(new Error(`Next no arrancó: ${output.slice(-1200)}`)), 90000);
    const onData = chunk => {
      output += chunk.toString();
      if (/\bReady in\b/.test(output)) { clearTimeout(timeout); resolve(); }
    };
    child.stdout.on("data", onData);
    child.stderr.on("data", onData);
    child.once("exit", code => { clearTimeout(timeout); reject(new Error(`Next terminó: ${code}; ${output.slice(-1200)}`)); });
  });
}

function fixture(broker) {
  const now = new Date().toISOString();
  const point = { timestamp: Date.now(), date: "Hoy", fullDate: "Hoy", totalValue: 120, totalInvested: 100, realProfit: 20, realProfitPct: 20 };
  const history = [
    { ...point, timestamp: Date.now() - 15 * 86400_000, date: "11 nov", fullDate: "11 nov", totalValue: 96, realProfit: -4, realProfitPct: -4, estimated: true,
      tradeEvents: [{ id: "deposit", type: "DEPOSIT", broker: "T212", timestamp: Date.now() - 15 * 86400_000, label: "Depósito de prueba" },
        { id: "buy", type: "BUY", broker: "T212", timestamp: Date.now() - 15 * 86400_000, label: "Compra de prueba" }] },
    { ...point, timestamp: Date.now() - 7 * 86400_000, date: "19 nov", fullDate: "19 nov", totalValue: 108, realProfit: 8, realProfitPct: 8, estimated: true,
      tradeEvents: [{ id: "sell", type: "SELL", broker: "T212", timestamp: Date.now() - 7 * 86400_000, label: "Venta de prueba" }] },
    point,
  ];
  const events = [
    { id: "t212-sell", type: "SELL", broker: "T212", timestamp: Date.parse("2025-01-04T10:00:00Z"), label: "Venta TEST · 25,00 € · 4 ene 2025" },
    { id: "revolut-buy", type: "BUY", broker: "REVOLUT", timestamp: Date.parse("2025-01-02T10:00:00Z"), label: "Compra CLOSED · 80,00 € · 2025-01-02" },
  ].filter(event => broker === "all" || (broker === "t212" ? event.broker === "T212" : event.broker === "REVOLUT"));
  return {
    accountSummary: { totalValue: 120, totalInvested: 100, realProfit: 20, realProfitPct: 20, unrealizedProfit: 0, dailyChange: { amount: 0, pct: 0 } },
    positions: [], unpricedPositions: [], metrics: { twr: null, sp500Comparison: null, maxDrawdown: null, maxConcentration: { ticker: "N/A", weightPct: 0, isAlert: false } },
    chartData: Object.fromEntries(["D", "W", "M", "6M", "Y", "ALL"].map(tf => [tf, history])),
    heatmap: [], transactions: [], tradeActivity: events, broker, lastUpdated: now, isDemoData: false,
    dataNotice: "Histórico de cartera no verificado",
    chartEventsNotice: "Curva histórica estimada",
  };
}

(async () => {
  try {
    const port = await freePort();
    server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "-H", "127.0.0.1", "-p", String(port)], {
      cwd: root,
      env: { ...process.env, DATABASE_URL: `file:${path.join(temp, "browser.db").replaceAll("\\", "/")}`,
        SNAPSHOT_CRON: "disabled-for-isolated-test", ENABLE_DEMO_FALLBACK: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await ready(server);
    browser = await chromium.launch({ headless: false });
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.route("**/api/portfolio?*", route => {
      const broker = new URL(route.request().url()).searchParams.get("broker") || "all";
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(fixture(broker)) });
    });
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: "Compras y ventas registradas" }).waitFor({ timeout: 30000 });
    await page.getByText("Venta TEST · 25,00 €", { exact: false }).waitFor();
    await page.getByText("Compra CLOSED · 80,00 €", { exact: false }).waitFor();
    assert.equal(await page.getByText("Histórico de cartera no verificado", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Curva histórica estimada", { exact: false }).count(), 0);
    assert.equal(await page.getByText("Evolución estimada", { exact: false }).count(), 0);
    assert.ok(await page.getByTestId("portfolio-chart").locator("svg.recharts-surface path.recharts-curve").count() > 0,
      "La curva no se dibujó");
    for (const type of ["DEPOSIT", "BUY", "SELL"]) {
      assert.ok(await page.getByTestId("portfolio-chart").locator(`[data-event-type="${type}"]`).count() > 0,
        `Falta el marcador ${type} en la curva`);
    }
    const periods = page.getByRole("group", { name: "Período del gráfico de cartera" });
    for (const period of ["1D", "1S", "6M", "1A", "TODO", "1M"]) {
      await periods.getByRole("button", { name: period, exact: true }).click();
      assert.equal(await periods.getByRole("button", { name: period, exact: true }).getAttribute("aria-pressed"), "true");
      assert.ok(await page.getByTestId("portfolio-chart").locator("svg.recharts-surface path.recharts-curve").count() > 0);
      assert.ok(await page.getByTestId("portfolio-chart").locator("[data-chart-event-marker]").count() > 0,
        `Faltan los marcadores en ${period}`);
    }
    const activity = page.getByRole("region", { name: "Compras y ventas" });
    await page.getByRole("button", { name: "Total Consolidado" }).click();
    await page.getByRole("button", { name: /Revolut Cartera de acciones/ }).click();
    await activity.getByText("Compra CLOSED · 80,00 €", { exact: false }).waitFor();
    assert.equal(await activity.getByText("Venta TEST · 25,00 €", { exact: false }).count(), 0);
    await page.getByRole("button", { name: "Revolut", exact: true }).first().click();
    await page.getByRole("button", { name: /Trading 212 Cuenta live/ }).click();
    await activity.getByText("Venta TEST · 25,00 €", { exact: false }).waitFor();
    assert.equal(await activity.getByText("Compra CLOSED · 80,00 €", { exact: false }).count(), 0);
    await page.setViewportSize({ width: 390, height: 844 });
    assert.equal(await page.getByRole("heading", { name: "Compras y ventas registradas" }).count(), 1);
    assert.ok((await page.evaluate(() => document.documentElement.scrollWidth)) <= 392, "Desbordamiento horizontal en móvil");
    const screenshot = path.join(temp, "dashboard-mobile.png");
    await page.screenshot({ path: screenshot, fullPage: true });
    console.log("PASS: curva estimada, compras y ventas visibles en escritorio y móvil");
    console.log(`Captura: ${screenshot}`);
  } finally {
    if (browser) await browser.close();
    if (server?.pid) {
      if (process.platform === "win32") {
        try { execFileSync("taskkill", ["/PID", String(server.pid), "/T", "/F"], { stdio: "ignore" }); } catch {}
      } else server.kill("SIGTERM");
    }
  }
})().catch(err => { console.error(err); process.exitCode = 1; });
