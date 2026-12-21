// Export only the fields shown in the CMA. No broker notes, contacts or media.
import { periods } from "../../public/comp/analysis.js";
export { periods };
export function buildSnapshot(raw, report, asOf) {
  const names = [
    "active",
    "pending",
    "inactive",
    "size",
    ...periods.map((n) => "sales" + n),
  ];
  for (const name of names) {
    const d = raw[name];
    const days = name.startsWith("sales")
      ? +name.slice(5)
      : ["size", "inactive"].includes(name)
        ? 365
        : 0;
    const from = days
      ? new Date(Date.parse(asOf) - days * 86400000).toISOString().slice(0, 10)
      : "";
    if (
      d.criteria.offMarketSince !== from ||
      (name === "size" &&
        (d.criteria.minLivingArea !== report.areaMin ||
          d.criteria.maxLivingArea !== report.areaMax))
    )
      throw Error("Unexpected search criteria");
    if (
      d.source !== "Pinergy" ||
      !d.complete ||
      d.truncated ||
      d.warnings.length ||
      d.reportedTotal !== d.results.length ||
      d.criteria.towns.join() !== report.town ||
      d.criteria.propertyTypes.join() !== "SF"
    )
      throw Error("Unconfirmed MLS results for " + name);
  }
  const ids = (name) => new Set(raw[name].results.map((x) => x.mlsNumber));
  const sizes = ids("size"),
    windows = periods.map((n) => ids("sales" + n));
  for (const [i, subset] of [...windows.slice(0, -1), sizes].entries()) {
    for (const id of subset)
      if (!windows[Math.min(i + 1, 3)].has(id))
        throw Error("Inconsistent MLS windows");
  }
  const rows = [];
  for (const group of ["active", "pending", "inactive", "sales365"]) {
    for (const x of raw[group].results) {
      const addr =
        x.address ||
        x.summary
          .split(" " + report.town + ", MA")[0]
          .replace(/^\[TYPE:SF\] \d+ \w+ /, "");
      const days = x.summary.match(/ (\d+) \$/)?.[1];
      if (
        !addr ||
        !/[a-z]/i.test(addr) ||
        !days ||
        !x.listPrice ||
        x.propertyType !== "SF" ||
        !x.summary.includes(" " + report.town + ", MA") ||
        (x.status === "SLD" && !x.soldPrice)
      )
        throw Error("Verify listing " + x.mlsNumber);
      const match = sizes.has(x.mlsNumber);
      const period = periods[windows.findIndex((w) => w.has(x.mlsNumber))] || 0;
      if (
        period &&
        (!/^\d{8}$/.test(x.mlsNumber) ||
          ![x.fullBaths, x.halfBaths].every(
            (n) => Number.isSafeInteger(n) && n >= 0
          ))
      )
        throw Error("Incomplete sale details for " + x.mlsNumber);
      rows.push([
        addr,
        x.status,
        x.listPrice,
        x.soldPrice || 0,
        +days,
        period,
        match,
        x.beds || 0,
        report.originalPrices[x.mlsNumber] || 0,
        ...(period ? [String(x.mlsNumber), x.fullBaths, x.halfBaths] : []),
      ]);
    }
  }
  return { asOf, rows };
}
