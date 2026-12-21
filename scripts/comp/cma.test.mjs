import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { updateMeeting } from "../../netlify/lib/meeting.mjs";
import { report, initialNotes } from "../../public/comp/109-cross/report.js";
import {
  validMarket,
  marketRows,
  average,
  matchHomes,
  proceeds,
} from "../../public/comp/analysis.js";
import { buildSnapshot } from "./snapshot.mjs";
const data = JSON.parse(
  readFileSync(
    new URL("../../public/comp/109-cross/market.json", import.meta.url)
  )
);
test("December 21 MLS export has distinct cohorts and no missing address labels", () => {
  assert(validMarket(data));
  const rows = marketRows(data);
  for (const [days, n] of [
    [30, 6],
    [90, 39],
    [180, 77],
    [365, 119],
  ])
    assert.equal(rows.filter((r) => r.sold && r.period <= days).length, n);
  assert.equal(rows.filter((r) => r.size).length, 44);
  assert.equal(rows.filter((r) => r.active).length, 9);
  assert.equal(rows.filter((r) => r.status === "CTG").length, 1);
  assert.equal(rows.filter((r) => r.status === "UAG").length, 11);
  assert.equal(rows.filter((r) => r.previous?.length).length, 4);
  assert.equal(rows.filter((r) => r.original > r.ask).length, 2);
  assert.equal(rows.filter((r) => r.closed).length, 38);
  assert.equal(average(rows.filter((r) => r.period === 30)), 34);
  for (const row of rows)
    if (row.size || !row.sold) assert.match(row.address, /\d+ .*?[A-Za-z]/);
  for (const id of report.highlights) {
    const h = report.homes.find((r) => r.id === id);
    const match = rows.find((r) => r.address.startsWith(h.address));
    assert.equal(match.sold, h.sold);
    assert.equal(match.days, h.days);
  }
  assert.equal(Object.keys(initialNotes).length, 8);
});
test("reject partial, invalid, and unsafe market data", () => {
  assert.throws(
    () =>
      buildSnapshot(
        {
          active: {
            criteria: { offMarketSince: "" },
            source: "Pinergy",
            complete: false,
          },
        },
        report,
        data.asOf
      ),
    /Unconfirmed/
  );
  assert(
    !validMarket({ ...data, rows: [["<b>", "ACT", 10, 0, 1, 0, false, 3, 0]] })
  );
  assert(
    !validMarket({
      ...data,
      rows: [["123 St", "SLD", 10, 5, 1, 0, false, 3, 0]],
    })
  );
});
test("a private draft and a price never hitch a ride with a summary", () => {
  const d = {
    recap: "My summary",
    price: "1350000",
    choices: { kitchen: "Updated" },
    intent: "draft",
  };
  const first = updateMeeting(d);
  assert.equal(first.published, null);
  const approve = {
    ...d,
    intent: "approve",
    approveRecap: true,
    approvePrice: false,
  };
  assert.equal(updateMeeting({ ...approve, approveRecap: false }, first), null);
  assert.equal(
    updateMeeting({ ...approve, price: "", approvePrice: true }, first),
    null
  );
  const recap = updateMeeting(approve, first);
  assert.equal(recap.published.price, "");
  assert.equal(recap.published.choices, undefined);
  const priced = updateMeeting({ ...approve, approvePrice: true }, recap);
  assert.equal(priced.published.price, d.price);
  const next = updateMeeting({ ...d, recap: "other" }, priced);
  assert.deepEqual(next.published, priced.published);
  assert.equal(
    updateMeeting({ ...d, intent: "withdraw" }, next).published,
    null
  );
  assert.equal(
    updateMeeting({ ...d, choices: { roof: "invented" } }, next),
    null
  );
});
test("walkthrough changes closest comparisons and prices", () => {
  const pair = (choices) =>
    matchHomes(report, choices)
      .slice(0, 2)
      .map((x) => x.home.sold);
  assert.deepEqual(pair({}), [1300000, 1452000]);
  assert.deepEqual(pair({ basement: "Finished" }), [1265000, 1410000]);
  assert.deepEqual(
    pair({ kitchen: "Updated", garage: "Two or more" }),
    [1452000, 1500001]
  );
});
test("net estimates subtract all costs, permit negative proceeds and reject invalid numbers", () => {
  const values = {
    sale: 1350000,
    fee: 4.5,
    credits: 8000,
    loan: 250000,
    costs: 12000,
  };
  assert.equal(proceeds(values), 1019250);
  assert.equal(proceeds({ ...values, loan: 1500000 }), -230750);
  for (const fee of [101, -1, NaN])
    assert.equal(proceeds({ ...values, fee }), null);
});
