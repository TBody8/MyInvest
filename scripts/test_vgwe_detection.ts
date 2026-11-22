import { isETF } from "../src/lib/utils";
import { execFile } from "child_process";
import { promisify } from "util";
import path from "path";

const execAsync = promisify(execFile);

async function runTests() {
  console.log("=== INICIANDO VALIDACIÓN DE DETECCIÓN DE VGWE Y ETFS ===");

  const testCases = [
    // VGWE variations
    { pos: { ticker: "VGWE", name: "Vang.FTSE A.-Wo.Hi.Di.Yi.U.ETFR" }, expected: true, label: "VGWE con nombre Xetra abreviado" },
    { pos: { ticker: "VGWE_DE_EQ", name: "Vanguard FTSE All-World High Dividend Yield" }, expected: true, label: "VGWE Trading212 ticker con nombre estándar" },
    { pos: { ticker: "VGWE", name: "VGWE" }, expected: true, label: "VGWE solo ticker sin nombre" },
    // Other ETFs
    { pos: { ticker: "VWCE", name: "Vanguard FTSE All-World UCITS ETF" }, expected: true, label: "VWCE Vanguard All-World" },
    { pos: { ticker: "VGWL", name: "Vanguard High Dividend Yield UCITS ETF" }, expected: true, label: "VGWL Vanguard High Div" },
    { pos: { ticker: "IUSQ", name: "iShares MSCI ACWI UCITS ETF" }, expected: true, label: "IUSQ iShares ACWI" },
    { pos: { ticker: "6AQQ", name: "Amundi NASDAQ-100 UCITS ETF" }, expected: true, label: "6AQQ Amundi Nasdaq" },
    { pos: { ticker: "IS0E", name: "iShares MSCI World Small Cap UCITS ETF" }, expected: true, label: "IS0E iShares Small Cap" },
    { pos: { ticker: "SPCX", name: "SPDR S&P 500 UCITS ETF" }, expected: true, label: "SPCX SPDR S&P 500" },
    // Stocks & Private/Conviction assets (must be FALSE)
    { pos: { ticker: "SPCX", name: "Space Exploration Technologies" }, expected: false, label: "SPCX SpaceX (Acción/Convicción)" },
    { pos: { ticker: "NVDA", name: "NVIDIA Corporation" }, expected: false, label: "NVDA (Acción individual)" },
    { pos: { ticker: "AVGO", name: "Broadcom Inc." }, expected: false, label: "AVGO (Acción individual)" },
    { pos: { ticker: "NFLX", name: "Netflix Inc." }, expected: false, label: "NFLX (Acción individual)" },
    { pos: { ticker: "CVX", name: "Chevron Corporation" }, expected: false, label: "CVX (Acción individual)" },
    { pos: { ticker: "VST", name: "Vistra Corp." }, expected: false, label: "VST (Acción individual)" },
  ];

  let passed = 0;
  let failed = 0;

  for (const tc of testCases) {
    const result = isETF(tc.pos);
    if (result === tc.expected) {
      console.log(`✅ [PASS] ${tc.label}: isETF = ${result}`);
      passed++;
    } else {
      console.error(`❌ [FAIL] ${tc.label}: esperado ${tc.expected}, obtenido ${result}`);
      failed++;
    }
  }

  // Verificar get_asset_opportunity_score.py
  console.log("\n--- Comprobando script cuantitativo Python para VGWE ---");
  const pyScript = path.join(process.cwd(), "src/lib/get_asset_opportunity_score.py");
  const { stdout } = await execAsync("python", [pyScript, "VGWE", "NVDA"]);
  const pyResult = JSON.parse(stdout.trim());

  if (pyResult.VGWE && pyResult.VGWE.isEtf === true && pyResult.VGWE.signal === "buy") {
    console.log("✅ [PASS] Python get_asset_opportunity_score detecta VGWE como ETF (DCA Sistemático / buy)");
    passed++;
  } else {
    console.error("❌ [FAIL] Python get_asset_opportunity_score no detectó VGWE correctamente:", pyResult.VGWE);
    failed++;
  }

  if (pyResult.NVDA && pyResult.NVDA.isEtf === false) {
    console.log("✅ [PASS] Python get_asset_opportunity_score detecta NVDA como Acción (evaluación de momento)");
    passed++;
  } else {
    console.error("❌ [FAIL] Python get_asset_opportunity_score detectó NVDA como ETF erróneamente:", pyResult.NVDA);
    failed++;
  }

  console.log(`\n=== RESUMEN: ${passed} pasados, ${failed} fallidos ===`);
  if (failed > 0) process.exit(1);
}

runTests().catch(err => {
  console.error("Error fatal en tests:", err);
  process.exit(1);
});
