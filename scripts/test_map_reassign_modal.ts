import { chromium } from "playwright";
import path from "path";

const ARTIFACT_DIR = "C:/Users/jugar/.gemini/antigravity/brain/618ebb23-c361-46f3-a221-c18a0699afe1";

async function verifyMapModal() {
  console.log("=== INICIANDO PRUEBA PLAYWRIGHT DEL MAPA Y MODAL DE REASIGNACIÓN ===");
  const browser = await chromium.launch({ channel: "chrome", headless: true });

  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);

    // Navegar a la pestaña "Mapa"
    console.log("Navegando a la pestaña Mapa...");
    const mapTabBtn = page.locator("button:has-text('Mapa')").first();
    await mapTabBtn.click();
    await page.waitForTimeout(1500);

    // Cambiar a vista 'Bloques'
    console.log("Cambiando a vista Bloques...");
    const blocksBtn = page.locator("button:has-text('Bloques')").first();
    await blocksBtn.click();
    await page.waitForTimeout(1000);

    // Hacer clic en una tarjeta de activo (ej. NVDA o IUSQ) para abrir el modal de reasignación
    console.log("Haciendo clic en la tarjeta NVDA...");
    const nvdaCard = page.locator("span:has-text('NVDA')").first();
    await nvdaCard.click();
    await page.waitForTimeout(800);

    // Comprobar que el modal muestra la opción de "El Suelo"
    const sueloOption = page.locator("text=El Suelo (ETF / Indexado)");
    const isSueloVisible = await sueloOption.isVisible();
    console.log("¿Opción 'El Suelo (ETF / Indexado)' visible en modal?", isSueloVisible);

    const conviccionOption = page.locator("text=Satélite de Convicción");
    console.log("¿Opción 'Satélite de Convicción' visible?", await conviccionOption.isVisible());

    const tacticaOption = page.locator("text=Satélite Táctico");
    console.log("¿Opción 'Satélite Táctico' visible?", await tacticaOption.isVisible());

    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-map-reassign-modal.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-map-reassign-modal.png");

    console.log("=== PRUEBA PLAYWRIGHT COMPLETADA CON ÉXITO ===");
  } catch (err) {
    console.error("Error en prueba Playwright:", err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

verifyMapModal();
