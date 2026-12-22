import test from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { devices, webkit } from "playwright";

test("112 Cross keeps the living room preview and opens the complete MLS gallery", async () => {
  const browser = await webkit.launch();
  try {
    for (const device of ["iPhone 13", "iPad Pro 11 landscape"]) {
      const page = await browser.newPage(devices[device]);
      page.setDefaultTimeout(5000);
      await page.route("**/*", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (!path.startsWith("/comp/")) return route.fulfill({ json: {} });
        return route.fulfill({
          path: fileURLToPath(new URL("../../public" + path, import.meta.url)),
        });
      });
      await page.goto("https://local.test/comp/109-cross/index.html?present=1");
      const slide = page.locator("#slide");
      const check = async (n) => {
        assert.equal(await page.locator("#count").textContent(), n + " / 41");
        assert.equal(await slide.getAttribute("src"), "images/73501416-" + n + ".webp");
        await slide.evaluate((img) => img.decode());
      };
      await page.locator(".featured button").first().tap();
      await check(6);
      await page.locator("#close").tap();
      await page.locator(".pair-link").tap();
      await page.locator(".duo button").first().tap();
      await check(6);
      await page.locator("#close").tap();
      await page.locator('.seg [data-page="map"]').tap();
      await page.locator(".photos button").first().tap();
      for (let n = 1; n <= 41; n++) {
        await check(n);
        await page.locator("#next").tap();
      }
      await check(1);
      await page.locator("#previous").tap();
      await check(41);
      // Swipe across the last/first boundary in both directions.
      for (const dx of [-130, 130]) {
        await slide.evaluate((img, delta) => {
          for (const type of ["touchstart", "touchend"]) {
            const start = type === "touchstart";
            const touch = { clientX: 180 + (start ? 0 : delta), clientY: 200 };
            img.dispatchEvent(Object.assign(new Event(type, { bubbles: true }), {
              touches: start ? [touch] : [],
              changedTouches: [touch],
            }));
          }
        }, dx);
        await check(dx < 0 ? 1 : 41);
      }
      await page.locator("#close").tap();
      await page.locator('[data-select="3"]').tap();
      await page.locator(".photos button").last().tap();
      assert.equal(await page.locator("#count").textContent(), "3 / 5");
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
