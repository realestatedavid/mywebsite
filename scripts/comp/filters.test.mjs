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
      await page.locator(".bar .btn").tap();
      await page.locator('[data-days="90"]').tap();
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
          .querySelectorAll(".inventory,.results details")
          .forEach((el) => (el.open = true))
      );
      const sections = await open();
      assert.equal(sections.length, 3);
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
      await page.locator(".guide select").selectOption("cover");
      await page.locator(".pair-link").tap();
      await page.locator('[data-column="0"]').selectOption("2");
      assert.match(await page.locator(".duo").innerText(), /1,265,000/);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test("presenter excluded, seller visits include the referral, time and comparisons", async () => {
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({ ...devices["iPhone 13"] });
    const posts = [];
    await page.route("**/*", (route) => {
      const req = route.request(),
        url = new URL(req.url());
      if (url.pathname.startsWith("/comp/"))
        return route.fulfill({
          path: fileURLToPath(
            new URL("../../public" + url.pathname, import.meta.url)
          ),
        });
      if (url.searchParams.get("action") === "visit")
        posts.push(JSON.parse(req.postData()));
      return route.fulfill({ json: { notes: {} } });
    });
    const url = "https://local.test/comp/109-cross/index.html?share=test";
    for (const present of [true, false]) {
      await page.goto(url + (present ? "&present=1" : ""));
      await page.locator("[data-pair]").tap();
      await page.locator(".read summary").tap();
      await page.locator(".duo button").first().tap();
      await page.locator("#close").tap();
      if (present) assert.equal(posts.length, 0);
    }
    await page.waitForTimeout(1100);
    await page.locator(".bar .btn").tap();
    await page.locator(".planning").waitFor();
    await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await page.waitForTimeout(80);
    const last = posts.at(-1);
    assert.equal(last.share, "test");
    assert(last.seconds >= 1);
    assert.equal(last.views["73501416"].comparisons, 1);
    assert(last.views["73501416"].photos > 0);
    await page.reload();
    await page.locator(".planning").waitFor();
    await page.waitForTimeout(100);
    assert.notEqual(posts.at(-1).id, last.id);
    assert.equal(posts.at(-1).browser, last.browser);
  } finally {
    await browser.close();
  }
});
