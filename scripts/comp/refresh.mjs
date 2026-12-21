// Run on the Mac with the existing protected MLS PIN operator.
import { homedir } from "node:os";
import { readFileSync } from "node:fs";
import { buildSnapshot, periods } from "./snapshot.mjs";
import { endpoint } from "../../public/comp/visits.js";
import { report } from "../../public/comp/109-cross/report.js";
const root = homedir() + "/Developer/repos/ai-agents/tools/mls-worker";
const { createLocalOperator } = await import(root + "/lib/local-operator.mjs");
const { searchProperties } = await import(root + "/lib/search.mjs");
const asOf = new Date().toLocaleDateString("en-CA", {
  timeZone: "America/New_York",
});
const since = (days) =>
  new Date(Date.parse(asOf) - 86400000 * days).toISOString().slice(0, 10);
const searches = {
  active: {},
  pending: { statuses: ["CTG", "UAG"] },
  inactive: { statuses: ["WDN", "EXP", "CAN"], offMarketSince: since(365) },
  ...Object.fromEntries(
    periods.map((n) => [
      "sales" + n,
      { status: "SLD", offMarketSince: since(n) },
    ])
  ),
  size: {
    status: "SLD",
    offMarketSince: since(365),
    minLivingArea: report.areaMin,
    maxLivingArea: report.areaMax,
  },
};
const raw = {};
process.chdir(root);
const operator = createLocalOperator("comp-" + report.slug);
try {
  for (const [name, params] of Object.entries(searches)) {
    raw[name] = await operator.run("search_properties", (page) =>
      searchProperties(
        page,
        { town: report.town, propertyType: "SF", maxResults: 250, ...params },
        { authMode: operator.authMode }
      )
    );
  }
} finally {
  await operator.close();
}
const snapshot = buildSnapshot(raw, report, asOf);
const url = "https://www.bostondavid.com" + endpoint(report.slug, "market");
const response = await fetch(url, {
  method: "POST",
  redirect: "error",
  headers: {
    "x-market-key": readFileSync(
      homedir() + "/.config/bostondavid/" + report.slug + ".market",
      "utf8"
    ).trim(),
  },
  body: JSON.stringify(snapshot),
});
if (!response.ok || !(await response.json()).ok)
  throw Error("Refresh rejected " + response.status);
const verified = await fetch(url, { cache: "no-store" }).then((r) => r.json());
if (JSON.stringify(verified) !== JSON.stringify(snapshot))
  throw Error("Unexpected market snapshot after update");
console.log(asOf, report.slug, snapshot.rows.length, "listing records");
