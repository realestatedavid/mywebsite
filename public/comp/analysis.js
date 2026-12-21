export const money = (n) =>
  n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
export const periods = [30, 90, 180, 365];
const states = {
  SLD: "Sold",
  CTG: "Contingent",
  UAG: "Pending",
  WDN: "Withdrawn",
  CAN: "Canceled",
  EXP: "Expired",
  PCG: "Price change",
  BOM: "Back on market",
  ACT: "Active",
  NEW: "New",
  EXT: "Extended",
  RAC: "Reactivated",
};
export function validMarket(data) {
  if (
    !data ||
    !/^\d{4}-\d\d-\d\d$/.test(data.asOf) ||
    !Number.isFinite(Date.parse(data.asOf)) ||
    !Array.isArray(data.rows) ||
    !data.rows.length ||
    data.rows.length > 1000
  )
    return false;
  return data.rows.every((row) => {
    if (!Array.isArray(row) || ![9, 12].includes(row.length)) return false;
    if (
      row.length === 12 &&
      (row[1] !== "SLD" ||
        !row[0] ||
        typeof row[9] !== "string" ||
        !/^\d{8}$/.test(row[9]) ||
        !row.slice(10).every((n) => Number.isSafeInteger(n) && n >= 0))
    )
      return false;
    const [address, status, ask, sold, days, period, size, beds, original] =
      row;
    return (
      typeof address === "string" &&
      address.length <= 100 &&
      !/[<>]/.test(address) &&
      typeof status === "string" &&
      Object.hasOwn(states, status) &&
      [ask, sold, days, period, beds, original].every(
        (n) => Number.isSafeInteger(n) && n >= 0
      ) &&
      ask > 0 &&
      typeof size === "boolean" &&
      (status === "SLD"
        ? sold > 0 && periods.includes(period) && (!size || !!address)
        : !!address && !sold && !period && !size)
    );
  });
}
const norm = (s) =>
  s
    .toLowerCase()
    .replace(/ street$/, " st")
    .replace(/ road$/, " rd")
    .replace(/ lane$/, " ln")
    .replace(/ avenue$/, " ave");
export function marketRows(data) {
  const rows = data.rows.map(
    ([
      address,
      status,
      ask,
      sold,
      days,
      period,
      size,
      beds,
      original,
      mls,
      full,
      half,
    ]) => {
      const closed = ["WDN", "EXP", "CAN"].includes(status);
      return {
        address,
        status,
        ask,
        sold,
        days,
        period,
        size,
        beds,
        original,
        mls,
        full,
        half,
        closed,
        label: states[status],
        active: !closed && !sold && !["CTG", "UAG"].includes(status),
      };
    }
  );
  for (const row of rows)
    if (row.active || ["CTG", "UAG"].includes(row.status)) {
      row.previous = rows.filter(
        (r) => r.closed && norm(r.address) === norm(row.address)
      );
    }
  return rows;
}
export const average = (rows) =>
  rows.length
    ? Math.round(rows.reduce((s, r) => s + r.days, 0) / rows.length)
    : null;
export function proceeds(values) {
  if (
    !values.sale ||
    Object.values(values).some((n) => !Number.isFinite(n) || n < 0) ||
    values.fee > 100
  )
    return null;
  return Math.round(
    values.sale * (1 - values.fee / 100) -
      values.loan -
      values.costs -
      values.credits
  );
}
export const items = {
  kitchen: ["Kitchen", "Needs work", "Maintained", "Updated"],
  baths: ["Bathrooms", "Needs work", "Maintained", "Updated"],
  layout: ["Main living space", "Limited", "Functional", "Open"],
  basement: ["Basement", "Needs work", "Unfinished", "Finished"],
  roof: ["Roof", "Needs work", "Serviceable", "Recent"],
  heating: ["Heating", "Needs work", "Serviceable", "Recent"],
  electrical: ["Electrical", "Needs work", "Serviceable", "Updated"],
  windows: ["Windows", "Needs work", "Serviceable", "Recent"],
  garage: ["Garage", "None", "One car", "Two or more"],
  parking: ["Driveway parking", "None", "One space", "Two or more"],
  yard: ["Yard", "Limited", "Typical", "Generous"],
  street: ["Street exposure", "Busy", "Typical", "Quiet"],
  finish: ["Overall condition", "Needs work", "Maintained", "Renovated"],
};
export function matchHomes(report, choices) {
  // Only score features documented for each comp. Other items remain review points.
  return report.homes
    .map((home) => {
      const matches = Object.keys(home.features).filter(
        (k) => choices[k] && home.features[k] === choices[k]
      );
      const distance = Math.abs(report.size - home.area);
      return {
        home,
        matches,
        score:
          matches.length * 2 +
          (home.sameStreet ? 1 : 0) -
          distance / report.size,
      };
    })
    .sort((a, b) => b.score - a.score);
}
