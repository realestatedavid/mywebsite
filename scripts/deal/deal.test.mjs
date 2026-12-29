import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, extname } from "node:path";
import { createHash } from "node:crypto";
import { BlobsServer } from "@netlify/blobs/server";
import { webkit, devices } from "playwright";
import { compute, defaults, parse } from "../../public/deal/model.js";

const near = (a, b, e = 1) => assert(Math.abs(a - b) <= e, `${a} vs ${b}`);

test("reproduces the Lynn closing", () => {
  const r = compute({ price: 390000, reno: 70500, legal: 1605.24, recording: 457.25 });
  near(r.loan, 382500, 0.01);
  near(r.fees, 9769.99, 0.01);
  // Statement adds 18 days of interest and the seller's tax credit.
  near(r.down + r.fees + 18 * ((r.initial * 0.105) / 360) + 1422.77, 90830.76, 0.02);
});
test("deposit is part of the cash to buy, never added on top", () => {
  const a = compute({ reno: 60000 }), b = compute({ reno: 60000, deposit: 25000 });
  assert.equal(a.toBuy, b.toBuy);
  near(a.atClosing + 10000, a.toBuy, 0.001);
});
test("cash ledger ties out and refinance uses the smaller limit", () => {
  const i = { reno: 60000, value: 620000, rent: 3500 };
  const r = compute(i);
  const holding = r.months.reduce((n, m) => n + m.holding, 0);
  near(r.invested, r.toBuy + 60000 + (r.interest - r.firstInterest) + holding - (60000 - 3 * 199), 0.01);
  near(r.payoff, 380000, 0.01);
  assert.equal(r.refi.limit, "rent");
  near(r.refi.dscr, 1, 1e-9);
  assert.equal(compute({ ...i, rent: 9000 }).refi.limit, "value");
  assert.equal(compute({ ...i, rent: 100 }).refi.loan, 0);
});
test("interest follows the timeline and the draws, and refinance cost is counted once", () => {
  const i = { reno: 60000, value: 620000, rent: 5000 };
  const r = compute(i), day = 0.105 / 360 * 365 / 12;
  // Balances by month: 320k, 340k, 360k, 380k, 380k.
  near(r.interest, 1780000 * day, 0.01);
  near(r.purchaseInterest, 1600000 * day, 0.01);
  near(r.drawInterest, 180000 * day, 0.01);
  near(compute({ ...i, refiMonths: 3 }).interest - r.interest, 380000 * day, 0.01);
  near(r.refiCost, r.refi.loan * 0.01 + 5250, 0.01);
  near(r.refi.back, r.refi.loan - r.payoff - r.refiCost - r.refi.escrow, 0.01);
  near(compute({ reno: 60000 }).refiCost, 3800 + 5250, 0.01);
});
test("the minimum appraisal and rent return exactly every dollar", () => {
  for (const extra of [{}, { minDscr: 1.25 }, { refiRate: 0 }, { value: 900000 }]) {
    const { need } = compute({ reno: 60000, ...extra });
    const r = compute({ reno: 60000, ...extra, value: extra.value ?? need.value, rent: need.rent });
    near(r.refi.left, 0, 0.5);
    assert(compute({ reno: 60000, ...extra, value: extra.value ?? need.value, rent: need.rent - 50 }).refi.left > 100);
  }
});
test("parses what people type", () => {
  assert.equal(parse("price", "$400,000"), 400000);
  assert.equal(parse("price", "400k"), 400000);
  assert.equal(parse("rent", ""), null);
  for (const bad of ["abc", "-5", "1e9"]) assert.equal(parse("rent", bad), undefined);
  assert.equal(parse("renoMonths", "2.5"), undefined);
});

let server, blobs, base, browser, handler;
const key = "test-key";
before(async () => {
  blobs = new BlobsServer({ directory: await mkdtemp(join(tmpdir(), "deal-")), token: "t" });
  const { port } = await blobs.start();
  process.env.NETLIFY_BLOBS_CONTEXT = Buffer.from(JSON.stringify({
    edgeURL: `http://localhost:${port}`, uncachedEdgeURL: `http://localhost:${port}`, token: "t", siteID: "s" })).toString("base64");
  // Swap in a test key so the real private key is never needed here.
  const src = await readFile(new URL("../../netlify/functions/deal-watch.mjs", import.meta.url), "utf8");
  const digest = createHash("sha256").update(key).digest("hex");
  const { writeFile, rm } = await import("node:fs/promises");
  const copy = new URL("../../netlify/lib/.deal-watch-test.mjs", import.meta.url);
  await writeFile(copy, src.replace(/digest: "[a-f0-9]{64}"/, `digest: "${digest}"`));
  try { handler = (await import(copy)).default; } finally { await rm(copy); }
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".woff2": "font/woff2" };
  server = createServer(async (req, res) => {
    const url = new URL(req.url, base);
    if (url.pathname.startsWith("/.netlify/")) {
      const chunks = []; for await (const c of req) chunks.push(c);
      const out = await handler(new Request(url, { method: req.method, headers: req.headers,
        body: req.method === "POST" ? Buffer.concat(chunks) : undefined }), { ip: "203.0.113.9" });
      res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(await out.text());
    }
    try {
      const path = url.pathname.endsWith("/") ? url.pathname + "index.html" : url.pathname;
      const file = await readFile(new URL("../../public" + path, import.meta.url));
      res.writeHead(200, { "Content-Type": types[extname(path)] || "application/octet-stream" }); res.end(file);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((ok) => server.listen(0, ok));
  base = `http://localhost:${server.address().port}`;
  browser = await webkit.launch();
});
after(async () => { await browser?.close(); server?.close(); await blobs?.stop(); });

test("phone walkthrough: enter numbers, see them on the private page", async () => {
  const context = await browser.newContext(devices["iPhone 13"]);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const share = (await readFile(new URL("../../netlify/functions/deal-watch.mjs", import.meta.url), "utf8")).match(/share: "(\w+)"/)[1];
  await page.goto(base + "/deal/andrew-randolph/?share=" + share);
  assert.match(await page.textContent(".seen"), /numbers you enter/);
  const shot = process.env.SHOTS;
  if (shot) await page.screenshot({ path: shot + "/empty.png" });
  for (const [name, value] of [["reno", "60k"], ["value", "600000"], ["rent", "4500"], ["rent", "4,200"]]) {
    await page.fill("#" + name, value);
    await page.locator("#" + name).blur();
  }
  await page.fill("#rent", "abc"); await page.locator("#rent").blur();
  assert.match(await page.textContent("#rent-hint"), /Enter 0/);
  await page.fill("#rent", "4,200"); await page.locator("#rent").blur();
  assert.equal(await page.inputValue("#reno"), "60,000");
  assert.match(await page.textContent("#answer"), /Cash remaining in the deal/);
  await page.click("summary");
  await page.fill("#refiRate", "6.875"); await page.locator("#refiRate").blur();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "sideways scroll");
  if (shot) { await page.click("summary"); await page.evaluate(() => scrollTo(0, 0)); await page.screenshot({ path: shot + "/full.png", fullPage: true }); await page.screenshot({ path: shot + "/top.png" }); }
  await page.waitForTimeout(1000);
  await page.reload();
  assert.equal(await page.inputValue("#rent"), "4,200", "numbers survive a return visit");
  await page.waitForTimeout(300);
  await page.goto(base + "/deal/andrew-randolph/?present=1");
  await page.goto(base + "/deal/andrew-randolph/watch/#" + key);
  await page.waitForSelector("section:not([hidden])");
  const seen = await page.textContent("main");
  for (const part of ["Renovation budget: $60,000", "Finished value: $600,000", "Monthly rent: $4,500", "Monthly rent: $4,200", "Refinance rate: 6.875%", "203.0.113.9", "Andrew's link"])
    assert(seen.includes(part), part);
  assert.equal(await page.locator(".visit").count(), 2);
  assert(!page.url().includes(key));
  if (shot) await page.screenshot({ path: shot + "/watch.png", fullPage: true });
  assert.deepEqual(errors, []);
  await context.close();
});
test("activity is locked and junk is refused", async () => {
  const url = base + "/.netlify/functions/deal-watch?deal=andrew-randolph&action=";
  assert.equal((await fetch(url + "dashboard")).status, 401);
  assert.equal((await fetch(url + "visit", { method: "POST", body: "{}" })).status, 400);
  assert.equal((await fetch(url + "visit", { method: "POST", body: "{}", headers: { origin: "https://evil.example" } })).status, 400);
  const id = crypto.randomUUID();
  const post = (sequence, inputs) => fetch(url + "visit", { method: "POST", body: JSON.stringify({ id, browser: id, sequence, inputs, changes: [[1, "<b>", 1], [1, 5, 2]] }) });
  await post(2, { reno: 5, price: "<script>" }); await post(1, { reno: 1 });
  const { visits } = await (await fetch(url + "dashboard", { headers: { "x-report-key": key } })).json();
  const v = visits.find((x) => x.browser === id);
  assert.deepEqual(v.inputs, { reno: 5 }); assert.equal(v.changes.length, 1); assert.equal(v.andrewLink, false);
});
