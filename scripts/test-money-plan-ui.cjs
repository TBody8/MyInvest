const assert = require("node:assert/strict");
const os = require("node:os");
const path = require("node:path");
const { chromium } = require("playwright");

(async () => {
  const browser = await chromium.launch({ headless: false });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await page.addInitScript(() => {
      Object.defineProperty(Crypto.prototype, "randomUUID", { configurable: true, value: undefined });
    });
    let plan = { version: 0, entries: [] };
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/api/money-plan", async route => {
      const method = route.request().method();
      if (method !== "GET") {
        const body = route.request().postDataJSON();
        if (body.version !== plan.version) return route.fulfill({
          status: 409, contentType: "application/json",
          body: JSON.stringify({ error: "El plan ha cambiado." }),
        });
        if (method === "POST") {
          const entry = { ...body.entry, id: body.entry.id || "test-entry-123" };
          plan = { version: plan.version + 1, entries: [entry] };
        } else if (method === "DELETE") {
          plan = { version: plan.version + 1, entries: [] };
        }
      }
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(plan) });
    });
    await page.goto("http://localhost:3000");
    assert.equal(await page.evaluate(() => typeof crypto.randomUUID), "undefined");
    await page.getByRole("button", { name: "Ajustes y sincronización" }).click();
    await page.getByRole("button", { name: /Plan de dinero/ }).click();
    await page.getByRole("heading", { name: "Plan de dinero" }).waitFor();
    await page.getByRole("button", { name: "Añadir aportación" }).click();
    const today = await page.evaluate(() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    });
    assert.equal(await page.getByLabel("Nota (opcional)").count(), 0, "La nota debe iniciar plegada");
    const dateToggle = page.locator('summary[aria-label^="Cambiar fecha:"]');
    assert.equal(await dateToggle.getAttribute("aria-label"), `Cambiar fecha: ${today}`);
    await dateToggle.click();
    assert.equal(await page.getByLabel("Fecha", { exact: true }).inputValue(), today);
    await page.getByLabel("Fecha", { exact: true }).fill("2020-01-01");
    assert.equal(await dateToggle.getAttribute("aria-label"), "Cambiar fecha: 2020-01-01");
    await page.getByLabel("Fecha", { exact: true }).fill(today);
    await dateToggle.click();
    await page.getByRole("button", { name: "Nota opcional" }).click();
    await page.getByLabel("Nota (opcional)").fill("Aportación de prueba");
    await page.getByRole("button", { name: "Nota opcional" }).click();
    assert.equal(await page.getByLabel("Nota (opcional)").count(), 0);
    await page.getByLabel("Para invertir · €").fill("1000");
    await page.getByLabel("Cash separado · €").fill("300");
    const investCard = page.getByTestId("money-invest");
    const separateCard = page.getByTestId("money-separate");
    const long = page.getByTestId("money-long");
    const short = page.getByTestId("money-short");
    const reserve = page.getByTestId("money-reserve");
    const resetAllocation = page.getByRole("button", { name: "Restablecer reparto objetivo" });
    assert.equal((await resetAllocation.innerText()).trim(), "", "El botón de reajuste solo debe mostrar el icono");
    assert.equal(await resetAllocation.locator("svg").count(), 1);
    const positions = await Promise.all([long, short, reserve].map(async item => item.boundingBox()));
    assert.ok(positions[0].y < positions[1].y && positions[1].y < positions[2].y, "Orden de bloques incorrecto");
    const backgrounds = await Promise.all([long, short, reserve].map(item => item.evaluate(element => getComputedStyle(element).backgroundColor)));
    assert.equal(new Set(backgrounds).size, 3, "Cada grupo necesita un fondo diferente");
    const upperBackgrounds = await Promise.all([investCard, separateCard].map(item => item.evaluate(element => getComputedStyle(element).backgroundColor)));
    assert.equal(new Set([...backgrounds, ...upperBackgrounds]).size, 5, "Los importes superiores deben tener fondos propios");
    const totalFont = await long.getByLabel("Total largo plazo · €").evaluate(element => parseFloat(getComputedStyle(element).fontSize));
    const detailFont = await long.getByRole("textbox", { name: "Suelo", exact: true }).evaluate(element => parseFloat(getComputedStyle(element).fontSize));
    assert.ok(totalFont > detailFont, "El total debe destacar sobre el desglose");
    assert.equal(await long.getByLabel("Total largo plazo · €").inputValue(), "640.00");
    assert.equal(await short.getByLabel("Total corto plazo · €").inputValue(), "160.00");
    assert.equal(await reserve.getByRole("textbox", { name: "Interest on Cash", exact: true }).inputValue(), "200.00");
    assert.equal(await long.getByRole("textbox", { name: "Suelo", exact: true }).inputValue(), "384.00");
    assert.equal(await long.getByRole("textbox", { name: "Convicción", exact: true }).inputValue(), "256.00");
    assert.equal(await short.getByRole("textbox", { name: "Interest on Cash", exact: true }).inputValue(), "160.00");
    await long.getByRole("textbox", { name: "Suelo", exact: true }).fill("400");
    assert.equal(await long.getByRole("textbox", { name: "Convicción", exact: true }).inputValue(), "240.00");
    await long.getByRole("textbox", { name: "Convicción", exact: true }).fill("250");
    assert.equal(await long.getByRole("textbox", { name: "Suelo", exact: true }).inputValue(), "390.00");
    await short.getByRole("textbox", { name: "Acciones", exact: true }).fill("60");
    assert.equal(await short.getByRole("textbox", { name: "Interest on Cash", exact: true }).inputValue(), "100.00");
    await short.getByRole("textbox", { name: "Interest on Cash", exact: true }).fill("40");
    assert.equal(await short.getByRole("textbox", { name: "Acciones", exact: true }).inputValue(), "120.00");
    await long.getByLabel("Total largo plazo · €").fill("700");
    assert.equal(await short.getByLabel("Total corto plazo · €").inputValue(), "100.00");
    assert.equal(await long.getByRole("textbox", { name: "Suelo", exact: true }).inputValue(), "426.56");
    await short.getByLabel("Total corto plazo · €").fill("120");
    assert.equal(await long.getByLabel("Total largo plazo · €").inputValue(), "680.00");
    await reserve.getByRole("textbox", { name: "Interest on Cash", exact: true }).fill("210");
    assert.equal(Number(await long.getByLabel("Total largo plazo · €").inputValue()) + Number(await short.getByLabel("Total corto plazo · €").inputValue()), 790);
    await long.getByRole("textbox", { name: "Suelo", exact: true }).fill("999");
    await page.getByRole("alert").getByText("supera el total de largo plazo", { exact: false }).waitFor();
    assert.equal(await long.getByRole("textbox", { name: "Suelo", exact: true }).inputValue(), "999");
    assert.equal(await page.getByRole("button", { name: "Guardar aportación" }).isDisabled(), true);
    await page.getByLabel("Cash separado · €").fill("301");
    await page.getByRole("alert").getByText("supera el total de largo plazo", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Guardar aportación" }).isDisabled(), true);
    await page.getByLabel("Cash separado · €").fill("300");
    await long.getByLabel("Total largo plazo · €").fill("900");
    await page.getByRole("alert").getByText("supera los", { exact: false }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Guardar aportación" }).isDisabled(), true);
    await long.getByLabel("Total largo plazo · €").fill("700");
    await short.getByLabel("Total corto plazo · €").fill("900");
    await page.getByRole("alert").getByText("El total de corto plazo supera", { exact: false }).waitFor();
    assert.equal(await short.getByLabel("Total corto plazo · €").inputValue(), "900");
    assert.equal(await page.getByRole("button", { name: "Guardar aportación" }).isDisabled(), true);
    await short.getByLabel("Total corto plazo · €").fill("100");
    await short.getByRole("textbox", { name: "Interest on Cash", exact: true }).fill("101");
    await page.getByRole("alert").getByText("supera el total de corto plazo", { exact: false }).waitFor();
    await reserve.getByRole("textbox", { name: "Interest on Cash", exact: true }).fill("1100");
    await page.getByRole("alert").getByText("La reserva supera", { exact: false }).waitFor();
    await page.getByRole("button", { name: "Restablecer reparto objetivo" }).click();
    assert.equal(await long.getByRole("textbox", { name: "Suelo", exact: true }).inputValue(), "384.00");
    assert.equal(await short.getByLabel("Total corto plazo · €").inputValue(), "160.00");
    await page.setViewportSize({ width: 390, height: 844 });
    for (const width of [390, 320]) {
      await page.setViewportSize({ width, height: 844 });
      const [left, right] = await Promise.all([investCard.boundingBox(), separateCard.boundingBox()]);
      assert.ok(left.x < right.x && Math.abs(left.y - right.y) < 2, `Importes superiores apilados a ${width}px`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), `Desbordamiento a ${width}px`);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const formScreenshot = path.join(os.tmpdir(), "money-plan-form-mobile.png");
    await page.screenshot({ path: formScreenshot, fullPage: true });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "Guardar aportación" }).click();
    await page.getByText("Registro guardado.").waitFor();
    assert.equal(plan.entries.length, 1);
    assert.match(plan.entries[0].id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(plan.entries[0].separateCashCents, 30000);
    assert.equal(plan.entries[0].date, today);
    assert.equal(plan.entries[0].note, "Aportación de prueba");
    await page.getByRole("group", { name: "Vista del reparto" }).getByRole("button", { name: "Objetivo" }).click();
    assert.equal(await page.getByRole("group", { name: "Vista del reparto" }).getByRole("button", { name: "Objetivo" }).getAttribute("aria-pressed"), "true");
    await page.getByRole("group", { name: "Vista del reparto" }).getByRole("button", { name: "Real" }).click();
    await page.getByRole("button", { name: "Historial (1)" }).click();
    await page.getByRole("button", { name: /Editar aportación del/ }).click();
    assert.equal(await page.getByLabel("Nota (opcional)").inputValue(), "Aportación de prueba");
    await short.getByRole("textbox", { name: "Acciones", exact: true }).fill("60");
    assert.equal(await short.getByRole("textbox", { name: "Interest on Cash", exact: true }).inputValue(), "100.00");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    assert.equal(plan.entries[0].shortSharesCents, 6000);
    await page.getByRole("button", { name: "Historial (1)" }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.getByText("Corto:", { exact: false }).count() > 0);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 2), "Desbordamiento móvil");
    const screenshot = path.join(os.tmpdir(), "money-plan-mobile.png");
    await page.screenshot({ path: screenshot, fullPage: true });
    page.on("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: "Historial (1)" }).click();
    await page.getByRole("button", { name: /Eliminar aportación del/ }).click();
    await page.getByText("Registro eliminado.").waitFor();
    assert.equal(plan.entries.length, 0);
    await page.getByRole("button", { name: "Añadir aportación" }).click();
    await page.getByLabel("Cash separado · €").fill("50");
    await page.getByRole("button", { name: "Guardar aportación" }).click();
    assert.equal(plan.entries[0].investCents, 0);
    assert.equal(plan.entries[0].separateCashCents, 5000);
    await page.getByRole("button", { name: /Eliminar aportación del/ }).click();
    await page.getByText("Registro eliminado.").waitFor();
    assert.deepEqual(errors, []);
    await page.getByRole("button", { name: "Volver a Mi Cartera" }).click();
    await page.getByRole("button", { name: "Ajustes y sincronización" }).click();
    await page.getByRole("button", { name: /Plan de dinero/ }).click();
    await page.getByText("Todavía no hay aportaciones registradas", { exact: false }).waitFor();
    console.log("PASS: Playwright escritorio/móvil, objetivos, alta, edición, borrado, vuelta a cartera y persistencia simulada");
    console.log(`Capturas: ${formScreenshot} · ${screenshot}`);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
