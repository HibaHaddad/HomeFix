// Run against a local Next build with Playwright Core and HOMEFIX_LOCAL_WEB_URL.
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { test } from "node:test";

test("Effacer les filtres réinitialise les deux sélecteurs et le lien de l’annuaire", { skip: !process.env.HOMEFIX_LOCAL_WEB_URL, timeout: 45000 }, async t => {
  const url = new URL(process.env.HOMEFIX_LOCAL_WEB_URL);
  assert.equal(url.hostname, "127.0.0.1");
  const { chromium } = createRequire(import.meta.url)("playwright-core");
  const browser = await chromium.launch({ channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  page.setDefaultTimeout(7000);
  await page.goto(url.href);
  const service = page.locator('select[name="q"]');
  const location = page.locator('select[name="location"]');
  for (const [category, region] of [["Plomberie", "Tunis"], ["", "Ariana"]]) {
    await service.selectOption(category);
    await location.selectOption(region);
    await page.getByRole("button", { name: "Rechercher", exact: true }).click();
    const reset = page.getByRole("button", { name: "Effacer les filtres" });
    await reset.waitFor();
    assert.ok((await page.locator("#trust").innerText()).includes(region));
    await reset.click();
    await reset.waitFor({ state: "hidden" });
    assert.equal(await service.inputValue(), "");
    assert.equal(await location.inputValue(), "");
    assert.equal(await page.locator('#trust a[href^="/dashboard/professionnels"]').first().getAttribute("href"), "/dashboard/professionnels");
  }
});
