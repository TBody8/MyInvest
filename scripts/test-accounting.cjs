const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const originalResolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) { return originalResolve.call(this, name.startsWith('@/') ? path.join(root, 'src', name.slice(2)) : name, ...args); };
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText, filename);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'investment-accounting-test-'));
process.env.DATABASE_URL = `file:${path.join(dir, 'isolated.db').replaceAll('\\', '/')}`;
let fxRequests = 0;
global.fetch = async url => {
  const symbol = decodeURIComponent(new URL(url).pathname.split('/').pop());
  const historical = new URL(url).searchParams.has('period1');
  const rate = symbol === 'EURUSD=X' ? 1.25 : 0.8;
  if (symbol.startsWith('EUR')) fxRequests++;
  const result = historical ? { timestamp: [Date.parse('2025-01-03T00:00:00Z') / 1000], indicators: { quote: [{ close: [rate] }] } }
    : { meta: { regularMarketPrice: 200, currency: symbol === 'VOD.L' ? 'GBp' : 'USD', chartPreviousClose: 190 } };
  return new Response(JSON.stringify({ chart: { result: [result] } }));
};
const prisma = require('../src/lib/db.ts').default;
const { saveRevolutPosition, getRevolutPositions, getRevolutTrades } = require('../src/lib/revolut.ts');
const { validatePurchase, addPurchase, readLedger } = require('../src/lib/revolutAccounting.ts');
const { getEurConversionRate } = require('../src/lib/quotes.ts');
const { parseTradingStatement } = require('../src/lib/revolutCsv.ts');

(async () => {
  try {
    const databases = await prisma.$queryRawUnsafe('PRAGMA database_list');
    assert.equal(path.resolve(databases.find(db => db.name === 'main').file), path.resolve(dir, 'isolated.db'),
      'Prueba cancelada: Prisma no está conectado a la base temporal');
    await prisma.$executeRawUnsafe('CREATE TABLE RevolutPosition (id INTEGER PRIMARY KEY AUTOINCREMENT, ticker TEXT UNIQUE NOT NULL, name TEXT, quantity REAL NOT NULL, averagePrice REAL NOT NULL, notes TEXT, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updatedAt DATETIME NOT NULL)');
    await prisma.$executeRawUnsafe('CREATE TABLE AppSetting (key TEXT PRIMARY KEY, value TEXT NOT NULL, updatedAt DATETIME NOT NULL)');
    await prisma.$executeRawUnsafe('CREATE TABLE AccountSnapshot (id INTEGER PRIMARY KEY AUTOINCREMENT, createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, date DATETIME NOT NULL UNIQUE, totalValue REAL NOT NULL, totalInvested REAL NOT NULL, realProfit REAL NOT NULL, realProfitPct REAL NOT NULL, unrealizedProfit REAL NOT NULL, realizedProfit REAL NOT NULL DEFAULT 0, totalDividends REAL NOT NULL DEFAULT 0, freeCash REAL NOT NULL, positionsCount INTEGER NOT NULL)');
    await prisma.$executeRawUnsafe('CREATE TABLE PositionSnapshot (id INTEGER PRIMARY KEY AUTOINCREMENT, snapshotId INTEGER NOT NULL REFERENCES AccountSnapshot(id) ON DELETE CASCADE, ticker TEXT NOT NULL, name TEXT, quantity REAL NOT NULL, averagePrice REAL NOT NULL, currentPrice REAL NOT NULL, ppl REAL NOT NULL, totalCost REAL NOT NULL, currentValue REAL NOT NULL, weight REAL NOT NULL)');
    const purchase = { ticker: 'AAPL', quantity: 0.125, averagePrice: 100, currency: 'USD', fillDate: '2025-01-05', isEdit: false, requestId: 'first-buy-0001' };
    for (const invalid of [{quantity: -1}, {quantity: Infinity}, {averagePrice: 0}, {fillDate: '2025-02-30'}, {fillDate: '2999-01-01'}, {isEdit: 'false'}]) assert.throws(() => validatePurchase({...purchase, ...invalid}));
    let result = await saveRevolutPosition(purchase);
    assert.equal(result.newQuantity, 0.125);
    assert.equal(result.newAveragePrice, 80);
    await saveRevolutPosition(purchase); // HTTP retry must not duplicate the purchase.
    result = await saveRevolutPosition({...purchase, quantity: 0.375, averagePrice: 200, requestId: 'second-buy-0002'});
    assert.equal(result.newQuantity, 0.5);
    assert.equal(result.newAveragePrice, 140);
    let row = await prisma.revolutPosition.findUnique({where: {ticker: 'AAPL'}});
    assert.equal(readLedger(row).purchases.length, 2);
    assert.equal(readLedger(row).purchases[0].eurPerUnit, 0.8);
    const callsBeforeEdit = fxRequests;
    await saveRevolutPosition({...purchase, quantity: row.quantity, averagePrice: row.averagePrice, currency: 'EUR', isEdit: true});
    row = await prisma.revolutPosition.findUnique({where: {ticker: 'AAPL'}});
    assert.equal(row.averagePrice, 140);
    assert.equal(fxRequests, callsBeforeEdit);
    await prisma.revolutPosition.create({data: {ticker: 'LEGACY', quantity: 2, averagePrice: 50, notes: 'user notes'}});
    await saveRevolutPosition({...purchase, ticker: 'LEGACY', quantity: 0.5, requestId: 'legacy-buy-0001'});
    row = await prisma.revolutPosition.findUnique({where: {ticker: 'LEGACY'}});
    assert.equal(row.quantity, 2.5);
    assert.equal(row.averagePrice, 56);
    assert.equal(readLedger(row).legacyNotes, 'user notes');
    assert.equal(await getEurConversionRate('GBp', '2025-01-05'), 0.0125);
    await Promise.all([1,2,3].map(i => saveRevolutPosition({...purchase, requestId: `concurrent-${i}`, quantity: 0.1})));
    row = await prisma.revolutPosition.findUnique({where: {ticker: 'AAPL'}});
    assert.ok(Math.abs(row.quantity - 0.8) < 1e-12);
    const precise = addPurchase(1e-8, 100, 2e-8, 200);
    assert.ok(Math.abs(precise.quantity - 3e-8) < 1e-20);
    console.log('PASS: validation, historical FX, fractional weighted cost, idempotence, edit EUR, legacy preservation, GBp, concurrent buys');
    const csv = 'Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate\n2025-01-02T15:00:00Z,TEST,SELL,0.5,USD 300,USD 150,USD,1.25\n2025-01-02T10:00:00Z,TEST,BUY,2,USD 100,USD 200,USD,1.25';
    const parsed = parseTradingStatement(csv).get('TEST');
    assert.equal(parsed.quantity, 1.5); assert.equal(parsed.averagePrice, 80);
    assert.throws(() => parseTradingStatement(csv.replace('SELL,0.5', 'SELL,3')));
    const quotedCsv = 'Date,Ticker,Type,Quantity,Price per share,Total Amount,Currency,FX Rate\n2025-01-01,QUOTED,BUY,2,"USD 1,000.50","USD 2,001.00",USD,1.25';
    assert.equal(parseTradingStatement(quotedCsv).get('QUOTED').averagePrice, 800.4);
    const { POST } = require('../src/app/api/revolut/import-csv/route.ts');
    const { NextRequest } = require('next/server');
    const request = () => new NextRequest('http://localhost/api/revolut/import-csv', { method: 'POST', body: JSON.stringify({csv}) });
    assert.equal((await POST(request())).status, 200);
    await prisma.revolutPosition.update({where: {ticker: 'TEST'}, data: {quantity: 2}});
    assert.equal((await POST(request())).status, 200);
    assert.equal((await prisma.revolutPosition.findUnique({where: {ticker:'TEST'}})).quantity, 2);
    const closedCsv = 'Date,Ticker,Type,Quantity,Total Amount,Currency,FX Rate\n2025-01-02T10:00:00Z,CLOSED,BUY,2,EUR 80,EUR,1\n2025-01-03T15:00:00Z,CLOSED,SELL,2,EUR 95,EUR,1';
    const closedRequest = () => new NextRequest('http://localhost/api/revolut/import-csv', { method: 'POST', body: JSON.stringify({csv: closedCsv}) });
    assert.equal((await POST(closedRequest())).status, 200);
    assert.equal((await POST(closedRequest())).status, 200);
    assert.equal(await prisma.revolutPosition.findUnique({where: {ticker:'CLOSED'}}), null);
    const historical = (await getRevolutTrades()).trades.filter(t => t.ticker === 'CLOSED');
    assert.deepEqual(historical.map(t => [t.type, t.totalEur]), [['BUY', 80], ['SELL', 95]]);
    assert.equal(historical[1].timestamp, Date.parse('2025-01-03T15:00:00Z'));
    await saveRevolutPosition({...purchase, ticker:'CLOSED', quantity:1, averagePrice:10, fillDate:'2025-01-05', requestId:'reopen-buy-0001'});
    const reopened = (await getRevolutTrades()).trades.filter(t => t.ticker === 'CLOSED');
    assert.deepEqual(reopened.map(t => t.type), ['BUY','SELL','BUY']);
    console.log('PASS: CSV chronological ordering, sell cost basis, quoted amounts, invalid oversell, atomic import, repeat import preserves later changes');
    process.env.T212_API_KEY = 'isolated-test-key';
    const calls = [];
    global.fetch = async url => {
      const u = new URL(url); calls.push(u.pathname + u.search);
      let data;
      if (u.pathname.endsWith('/summary')) data = {currency:'EUR',totalValue:120,cash:{availableToTrade:10},investments:{currentValue:110,unrealizedProfitLoss:10,realizedProfitLoss:3}};
      else if (u.pathname.endsWith('/positions')) data = [{instrument:{ticker:'AAPL_US_EQ',currency:'USD'},quantity:0.5,currentPrice:250,walletImpact:{currency:'EUR',totalCost:100,currentValue:110,unrealizedProfitLoss:10}}];
      else if (u.pathname.endsWith('/orders')) data = {items:[
        {order:{side:'SELL',ticker:'AAPL_US_EQ'},fill:{id:'sell-1',type:'TRADE',quantity:0.1,filledAt:'2025-01-04T10:00:00Z',walletImpact:{currency:'EUR',netValue:25}}},
        {order:{side:'BUY',ticker:'AAPL_US_EQ'},fill:{id:'buy-1',type:'TRADE',quantity:0.2,filledAt:'2025-01-02T10:00:00Z',walletImpact:{currency:'USD',netValue:28}}}
      ]};
      else data = u.searchParams.has('cursor') ? {items:[{reference:'tx2',dateTime:'2025-01-03',type:'WITHDRAW',amount:20}]} : {items:[{reference:'tx1',dateTime:'2025-01-01',type:'DEPOSIT',amount:120}],nextPagePath:'/api/v0/equity/history/transactions?cursor=page2'};
      return new Response(JSON.stringify(data));
    };
    const t212 = require('../src/lib/trading212.ts');
    const summaries = await Promise.all([t212.getAccountSummary(),t212.getAccountSummary()]);
    assert.equal(calls.filter(c=>c.endsWith('/summary')).length,1);
    assert.equal(summaries[0].investments.result,3);
    const txs = await t212.getCashTransactions();
    assert.equal(txs.length,2);
    assert.equal(txs.reduce((s,t)=>s+(t.type==='DEPOSIT'?t.amount:-Math.abs(t.amount)),0),100);
    const ps = await t212.getPositions();
    assert.equal(ps[0].averagePrice,200);
    assert.equal(ps[0].currentValue,110);
    assert.equal(ps[0].nativeCurrentPrice,250);
    console.log('PASS: T212 coalesced requests, complete pagination, withdrawals, EUR wallet costs and native quotes');
    const { GET } = require('../src/app/api/portfolio/route.ts');
    for (const broker of ['all','t212','revolut']) {
      const response = await GET(new NextRequest(`http://localhost/api/portfolio?broker=${broker}`));
      assert.equal(response.status, 200, `Portfolio ${broker}: ${await response.clone().text()}`);
      const dashboard = await response.json();
      assert.equal(dashboard.metrics.twr, null);
      assert.equal(dashboard.metrics.sp500Comparison, null);
      assert.equal(dashboard.heatmap.length, 0);
      assert.equal(dashboard.chartData.ALL.length, 1);
      assert.match(dashboard.chartData.ALL[0].fullDate, /^Hoy, \d{2}:\d{2}$/);
      for (const position of dashboard.positions) {
        assert.ok(Math.abs(position.capitalWeightPct
          - position.totalCost / dashboard.accountSummary.totalInvested * 100) < 0.01,
          `${broker}: peso debe usar coste / aportaciones netas, no cotización`);
      }
      const events = dashboard.tradeActivity;
      assert.ok(events.some(e => e.type === 'SELL' && e.broker === (broker === 'revolut' ? 'REVOLUT' : 'T212')));
      assert.ok(events.some(e => e.type === 'BUY' && e.broker === (broker === 'revolut' ? 'REVOLUT' : 'T212')));
      if (broker === 't212') {
        assert.equal(events.some(e => e.broker === 'REVOLUT'), false);
        assert.equal(dashboard.accountSummary.totalInvested, 100);
        assert.equal(dashboard.accountSummary.realProfit, 20);
      }
      if (broker === 'revolut') assert.equal(events.some(e => e.broker === 'T212'), false);
      if (broker === 'all') assert.ok(events.some(e => e.broker === 'REVOLUT'));
    }
    console.log('PASS: real portfolio route in isolated DB, broker filters, both trade types, zero fabricated history');
    const originalFetch = global.fetch;
    global.fetch = async url => {
      const u = new URL(url);
      if (u.pathname.includes('/v8/finance/chart/') && u.searchParams.has('range')) {
        const timestamps = [20,15,10,5,1].map(days => Math.floor((Date.now() - days * 86400_000) / 1000));
        return new Response(JSON.stringify({chart:{result:[{meta:{regularMarketPrice:200,currency:'USD',chartPreviousClose:190},
          timestamp:timestamps,indicators:{quote:[{close:[180,184,188,194,200]}]}}]}}));
      }
      return originalFetch(url);
    };
    const chartResponse = await GET(new NextRequest('http://localhost/api/portfolio?broker=t212&force=true'));
    assert.equal(chartResponse.status, 200);
    const chartPayload = await chartResponse.json();
    assert.ok(chartPayload.chartData.M.length > 2);
    assert.ok(chartPayload.chartData.M.slice(0,-1).every(p => p.estimated));
    assert.equal(chartPayload.chartData.M.at(-1).estimated, undefined);
    assert.equal(chartPayload.metrics.twr, null);
    assert.equal(chartPayload.heatmap.length, 0);
    for (const broker of ['revolut','all']) {
      const response = await GET(new NextRequest(`http://localhost/api/portfolio?broker=${broker}`));
      assert.equal(response.status, 200);
      const restored = await response.json();
      assert.ok(restored.chartData.M.length > 2, `${broker}: no hay curva histórica`);
      assert.ok(restored.chartData.M.slice(0,-1).every(p => p.estimated));
      assert.equal(restored.metrics.twr, null);
    }
    console.log('PASS: T212, Revolut y Total recuperan la curva sin confundir estimaciones con valoraciones observadas');
    global.fetch = originalFetch;
    const { captureSnapshot, getChartPoints } = require('../src/lib/snapshots.ts');
    assert.equal((await captureSnapshot()).success, true);
    const verifiedSnapshot = await prisma.accountSnapshot.findFirst();
    assert.equal(verifiedSnapshot.totalInvested, 100);
    assert.equal(verifiedSnapshot.realProfit, 20);
    assert.equal((await prisma.positionSnapshot.count()), 1);
    assert.equal((await getChartPoints('ALL')).length, 0);
    const availableFetch = global.fetch;
    t212.clearApiCache();
    global.fetch = async url => String(url).includes('/equity/history/orders')
      ? Promise.reject(new Error('order history unavailable'))
      : availableFetch(url);
    const partialResponse = await GET(new NextRequest('http://localhost/api/portfolio?broker=t212'));
    assert.equal(partialResponse.status, 200);
    const partial = await partialResponse.json();
    assert.equal(partial.tradeActivity.length, 0);
    assert.match(partial.tradeActivityNotice, /incompleta/);
    t212.clearApiCache();
    global.fetch = async () => { throw new Error('T212 temporarily unavailable'); };
    const failed = await captureSnapshot();
    assert.equal(failed.success, false);
    assert.match(failed.error, /temporarily unavailable/);
    assert.equal(await prisma.accountSnapshot.count(), 1);
    console.log('PASS: isolated snapshot preserves deposits/withdrawals; provider outage does not overwrite it');
  } finally { await prisma.$disconnect(); fs.rmSync(dir, {recursive: true, force: true}); }
})().catch(error => { console.error(error); process.exitCode = 1; });
