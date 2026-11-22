import { chromium } from "playwright";
import path from "path";

const ARTIFACT_DIR = "C:/Users/jugar/.gemini/antigravity/brain/618ebb23-c361-46f3-a221-c18a0699afe1";

async function run() {
  console.log("Iniciando verificación Playwright Mobile y Desktop...");
  const browser = await chromium.launch({ channel: "chrome", headless: true });

  try {
    // 1. Prueba en Vista Móvil (390 x 844 - iPhone 14)
    console.log("1. Probando en resolución Móvil (390x844)...");
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    const mobilePage = await mobileContext.newPage();
    await mobilePage.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await mobilePage.waitForTimeout(2000);

    const rebalanceBtn = mobilePage.locator("button:has-text('Rebalancear')").first();
    await rebalanceBtn.scrollIntoViewIfNeeded();
    await rebalanceBtn.click();
    await mobilePage.waitForTimeout(2500);

    // Screenshot del Drawer en móvil
    await mobilePage.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-mobile-rebalance-drawer.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-mobile-rebalance-drawer.png");

    // Tocar (Tap) sobre un badge de oportunidad (ej. NVDA o AVGO) para expandir los motivos cuantitativos
    console.log("Tocando badge de oportunidad para desplegar detalles cuantitativos en móvil...");
    const oppBadge = mobilePage.locator("button:has-text('Momento')").first();
    await oppBadge.scrollIntoViewIfNeeded();
    await oppBadge.click();
    await mobilePage.waitForTimeout(1000);

    await mobilePage.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-mobile-expanded-detail.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-mobile-expanded-detail.png");

    await mobileContext.close();

    // 2. Prueba en Vista Escritorio (1440 x 900)
    console.log("2. Probando en resolución Escritorio (1440x900)...");
    const desktopContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const desktopPage = await desktopContext.newPage();
    await desktopPage.goto("http://localhost:3000", { waitUntil: "networkidle" });
    await desktopPage.waitForTimeout(2000);

    const deskRebalanceBtn = desktopPage.locator("button:has-text('Rebalancear')").first();
    await deskRebalanceBtn.click();
    await desktopPage.waitForTimeout(2500);

    // Expandir detalle de un activo
    const deskBadge = desktopPage.locator("button:has-text('Momento')").first();
    if (await deskBadge.isVisible()) {
      await deskBadge.click();
      await desktopPage.waitForTimeout(1000);
    }

    await desktopPage.screenshot({
      path: path.join(ARTIFACT_DIR, "playwright-desktop-smart-rebalance.png"),
      fullPage: false,
    });
    console.log("Screenshot guardado: playwright-desktop-smart-rebalance.png");

    await desktopContext.close();
    console.log("¡Pruebas móviles y de escritorio completadas con ÉXITO!");
  } catch (err) {
    console.error("Error en test:", err);
  } finally {
    await browser.close();
  }
}

run();
