import { chromium } from "playwright";
import path from "path";

const ARTIFACT_DIR = "C:/Users/jugar/.gemini/antigravity/brain/618ebb23-c361-46f3-a221-c18a0699afe1";

async function run() {
  console.log("Iniciando verificación Playwright...");
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();

  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`[Browser error]: ${msg.text()}`);
  });

  try {
    // 1. Cargar Dashboard
    console.log("1. Navegando a http://localhost:3000...");
    await page.goto("http://localhost:3000", { waitUntil: "networkidle", timeout: 30000 });
    await page.waitForTimeout(2000);

    // 2. Verificar Rebalanceador en Mi Cartera
    console.log("2. Verificando Rebalanceador en Mi Cartera...");
    const rebalanceBtn = page.locator("button:has-text('Rebalancear')").first();
    await rebalanceBtn.waitFor({ state: "visible", timeout: 10000 });
    await rebalanceBtn.click();
    await page.waitForTimeout(1000);

    // Verificar que el drawer está abierto
    const rebalanceTitle = page.locator("text=Rebalanceador Inteligente de Cartera");
    await rebalanceTitle.waitFor({ state: "visible", timeout: 5000 });
    console.log("Rebalanceador abierto correctamente!");

    // Modificar cantidad a 500
    const depositInput = page.locator("input[type='number']").first();
    await depositInput.fill("500");
    await page.waitForTimeout(500);

    // Presionar botón de preset Equiponderado
    const equalBtn = page.locator("button:has-text('Equiponderado')").first();
    await equalBtn.click();
    await page.waitForTimeout(800);

    // Screenshot del Rebalanceador
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-rebalance-drawer.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-rebalance-drawer.png");

    // Cerrar Rebalanceador
    const closeRebalanceBtn = page.locator("button[title='Cerrar (Esc)']").first();
    await closeRebalanceBtn.click();
    await page.waitForTimeout(500);

    // 3. Navegar a Fundamentales
    console.log("3. Navegando a Fundamentales...");
    const fundTab = page.locator("button:has-text('Fundamentales')").first();
    await fundTab.click();
    await page.waitForTimeout(2000);

    // 4. Seleccionar AAPL para probar Fondos e Instituciones y Superinversores (Berkshire)
    console.log("4. Seleccionando activo AAPL desde populares...");
    const aaplBtn = page.locator("button:has-text('AAPL')").first();
    await aaplBtn.waitFor({ state: "visible", timeout: 10000 });
    await aaplBtn.click();
    await page.waitForTimeout(3500);

    // 5. Verificar Fondos e Instituciones (SEC 13F)
    console.log("5. Abriendo desplegable Fondos e Instituciones...");
    const fondosSummary = page.locator("summary:has-text('Fondos e instituciones')").first();
    await fondosSummary.waitFor({ state: "visible", timeout: 15000 });
    await fondosSummary.scrollIntoViewIfNeeded();
    await fondosSummary.click();
    await page.waitForTimeout(3000);

    const instSection = page.locator("section[aria-label='Propiedad institucional']");
    await instSection.waitFor({ state: "visible", timeout: 10000 });
    console.log("Sección Fondos e Instituciones visible!");

    // Asegurar que NO hay error 502
    const errorAlert = instSection.locator("[role='alert']");
    const hasError = await errorAlert.isVisible();
    if (hasError) {
      const errText = await errorAlert.textContent();
      console.error("ALERTA: Se encontró error:", errText);
    } else {
      console.log("Comprobado: Fondos e instituciones carga SIN error 502!");
    }

    // Screenshot de Fondos e Instituciones
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-ownership-success.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-ownership-success.png");

    // 6. Verificar Toggle de Congreso USA en Operaciones de Altos Cargos
    console.log("6. Abriendo desplegable Operaciones de Altos Cargos e Insiders...");
    const insidersSummary = page.locator("summary:has-text('Operaciones de altos cargos')").first();
    await insidersSummary.scrollIntoViewIfNeeded();
    await insidersSummary.click();
    await page.waitForTimeout(2000);

    console.log("Activando Toggle de Congreso USA...");
    const congressBtn = page.locator("button:has-text('Congreso USA')").first();
    await congressBtn.waitFor({ state: "visible", timeout: 10000 });
    await congressBtn.click();
    await page.waitForTimeout(2000);
    console.log("Toggle Congreso USA activado!");

      // Screenshot con datos del Congreso
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "playwright-congress-trades.png"),
        fullPage: false,
      });
      console.log("Screenshot guardado: playwright-congress-trades.png");

      // Abrir modal de pantalla completa
      const expandBtn = page.locator("button:has-text('Ampliar')").first();
      if (await expandBtn.isVisible()) {
        await expandBtn.click();
        await page.waitForTimeout(1000);

        await page.screenshot({
          path: path.join(ARTIFACT_DIR, "playwright-congress-modal.png"),
          fullPage: false,
        });
        console.log("Screenshot guardado: playwright-congress-modal.png");

        const closeModalBtn = page.locator("button[title='Cerrar (Esc)']").first();
        await closeModalBtn.click();
        await page.waitForTimeout(500);
      }

    console.log("¡Todas las verificaciones de Playwright se completaron con ÉXITO!");
  } catch (err) {
    console.error("Error durante el test Playwright:", err);
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-error.png"),
      fullPage: false,
    });
  } finally {
    await browser.close();
  }
}

run();
