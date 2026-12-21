import test from "node:test";
import assert from "node:assert/strict";
import { webkit, devices } from "playwright";
import { fileURLToPath } from "node:url";

test("changing sales groups preserves open sections and position on iPad and iPhone", async () => {
  const browser = await webkit.launch();
  try {
    for (const device of ["iPad Pro 11", "iPhone 13"]) {
      const page = await browser.newPage({
        ...devices[device],
        ...(device.startsWith("iPad")
          ? { viewport: { width: 1194, height: 834 } }
          : {}),
      });
      page.setDefaultTimeout(5000);
      await page.route("**/*", (route) => {
        const path = new URL(route.request().url()).pathname;
        if (path.startsWith("/comp/"))
          return route.fulfill({
            path: fileURLToPath(
              new URL("../../public" + path, import.meta.url)
            ),
          });
        return route.fulfill({ json: { notes: {} } });
      });
      await page.goto("https://local.test/comp/109-cross/index.html?present=1");
      const group = page.locator(".filter select");
      await group.waitFor();
      const open = () =>
        page.evaluate(() =>
          [...document.querySelectorAll("details[open]")].map(
            (e) => e.className
          )
        );
      await page.evaluate(() =>
        document
          .querySelectorAll(".inventory,.net,.results details,.strategy")
          .forEach((el) => (el.open = true))
      );
      const sections = await open();
      assert.equal(sections.length, 5);
      await group.evaluate((el) => el.scrollIntoView({ block: "center" }));
      for (const [value, n] of [
        ["town", 39],
        ["ask", null],
        ["size", 15],
      ]) {
        const top = await page.evaluate(() => scrollY);
        await group.selectOption(value);
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(resolve))
            )
        );
        assert.deepEqual(
          await open(),
          sections,
          "Sales filter closed expanded content"
        );
        assert(
          Math.abs((await page.evaluate(() => scrollY)) - top) < 4,
          "Sales filter moved the viewport"
        );
        if (n)
          assert.equal(
            await page.locator(".results dd").first().innerText(),
            String(n)
          );
      }
      await page.locator('[data-days="365"]').tap();
      assert.deepEqual(await open(), sections);
      assert.equal(await page.locator(".results .r").count(), 44);
      await page.locator(".pair-link").tap();
      await page.locator('[data-column="0"]').selectOption("2");
      assert.match(await page.locator(".duo").innerText(), /1,265,000/);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});
