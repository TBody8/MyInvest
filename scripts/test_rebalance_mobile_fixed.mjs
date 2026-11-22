import { chromium } from "playwright";
import path from "path";

const ARTIFACT_DIR = "C:/Users/jugar/.gemini/antigravity/brain/618ebb23-c361-46f3-a221-c18a0699afe1";

async function verifyMobileFixed() {
  console.log("=== INICIANDO VERIFICACIÓN DE SCROLL MÓVIL EN REBALANCE DRAWER ===");
  const browser = await chromium.launch({ channel: "chrome", headless: true });

  try {
    // 1. Vista Móvil (390 x 844 - iPhone 14)
    console.log("1. Configurando contexto móvil (390x844 con touch)...");
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const page = await mobileContext.newPage();
    await page.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await page.waitForTimeout(2000);

    const rebalanceBtn = page.locator("button:has-text('Rebalancear')").first();
    await rebalanceBtn.scrollIntoViewIfNeeded();
    await rebalanceBtn.click();
    await page.waitForTimeout(2000);

    // Captura inicial superior en móvil
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-mobile-rebalance-top.png"),
      fullPage: false,
    });
    console.log("Screenshot superior guardado: playwright-mobile-rebalance-top.png");

    // Verificar contenedor scrollable
    const scrollStatus = await page.evaluate(() => {
      const scrollable = document.querySelector(".flex-1.min-h-0.overflow-y-auto");
      if (!scrollable) return null;
      return {
        scrollHeight: scrollable.scrollHeight,
        clientHeight: scrollable.clientHeight,
        scrollTop: scrollable.scrollTop,
        canScroll: scrollable.scrollHeight > scrollable.clientHeight,
      };
    });
    console.log("Estado de scroll en móvil:", scrollStatus);

    if (!scrollStatus || !scrollStatus.canScroll) {
      throw new Error("El contenedor no es desplazable (scrollHeight <= clientHeight)");
    }

    // Scroll hacia el final de la lista
    console.log("Desplazando scroll táctil hacia abajo...");
    await page.evaluate(() => {
      const scrollable = document.querySelector(".flex-1.min-h-0.overflow-y-auto");
      if (scrollable) {
        scrollable.scrollTop = scrollable.scrollHeight;
      }
    });
    await page.waitForTimeout(1000);

    // Verificar visibilidad del último activo (OMH o SPCX)
    const omhTicker = page.locator("strong:has-text('OMH')").first();
    const isOmhVisible = await omhTicker.isVisible();
    console.log("¿Último activo (OMH) visible tras hacer scroll?", isOmhVisible);

    // Captura inferior con el scroll completado
    await page.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-mobile-rebalance-bottom.png"),
      fullPage: false,
    });
    console.log("Screenshot inferior guardado: playwright-mobile-rebalance-bottom.png");

    // Probar desplegar detalle táctil de NVDA
    console.log("Desplegando análisis de oportunidad...");
    const oppBtn = page.locator("button:has-text('Momento')").first();
    if (await oppBtn.isVisible()) {
      await oppBtn.click();
      await page.waitForTimeout(800);
      await page.screenshot({
        path: path.join(ARTIFACT_DIR, "playwright-mobile-rebalance-expanded.png"),
        fullPage: false,
      });
      console.log("Screenshot con detalle expandido guardado: playwright-mobile-rebalance-expanded.png");
    }

    await mobileContext.close();

    // 2. Vista Escritorio (1440 x 900)
    console.log("2. Probando resolución de escritorio (1440x900)...");
    const desktopContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const desktopPage = await desktopContext.newPage();
    await desktopPage.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(2000);

    const deskRebalanceBtn = desktopPage.locator("button:has-text('Rebalancear')").first();
    await deskRebalanceBtn.click();
    await desktopPage.waitForTimeout(2000);

    await desktopPage.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-desktop-rebalance-fixed.png"),
      fullPage: false,
    });
    console.log("Screenshot de escritorio guardado: playwright-desktop-rebalance-fixed.png");

    await desktopContext.close();
    console.log("=== VERIFICACIÓN COMPLETADA CON ÉXITO ===");
  } catch (err) {
    console.error("Error durante verificación:", err);
    process.exit(1);
  } finally {
    await browser.close();
  }
}

verifyMobileFixed();
