import {
  average,
  marketRows,
  money,
  periods,
  proceeds,
  validMarket,
} from "./analysis.js";
import { endpoint } from "./visits.js";
const amount = (n) => n.toLocaleString("en-US");
const text = (s) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const shortDate = (iso) =>
  new Date(iso + "T12:00:00").toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
const median = (xs) => {
  const a = [...xs].sort((a, b) => a - b);
  return a.length
    ? (a[Math.floor(a.length / 2)] + a[Math.floor((a.length - 1) / 2)]) / 2
    : null;
};
const duration = (n) => (n === null ? "N/A" : n + " days");
const stats = (entries) =>
  '<dl class="facts">' +
  entries
    .map(([label, n]) => `<div><dt>${label}</dt><dd>${n}</dd></div>`)
    .join("") +
  "</dl>";
const table = (rows) =>
  rows
    .map(
      ({ address, label, days, ask, sold, original, beds }) =>
        `<div class="r"><span>${text(address)}<small>${label} · ${
          beds ? beds + " bed · " : ""
        }${days} days</small></span><b>${money(ask)}<small>List</small></b><b>${
          sold
            ? money(sold) + "<small>Sold</small>"
            : original > ask
            ? money(original) + "<small>Original</small>"
            : ""
        }</b></div>`
    )
    .join("");
const list = (name, rows, description = "") =>
  `<details><summary>${name} (${rows.length})</summary><p class="desc">${
    description || (!rows.length ? "No matches in this search." : "")
  }</p>${table(rows)}</details>`;
export function meetingView(node, report, meeting) {
  if (!node) return;
  const date = today();
  const message =
    date === report.appointment
      ? "I’ll update this section after today’s appointment with a summary of our discussion, my pricing recommendation and the next steps."
      : date < report.appointment
      ? "I’ll add a summary and pricing recommendation after our appointment."
      : "I’ll share a summary of our discussion and my recommendations here once my review is complete.";
  node.innerHTML = "<h3>Notes from our meeting</h3><p></p>";
  node.querySelector("p").textContent = meeting?.recap || message;
  if (meeting?.price)
    node.insertAdjacentHTML(
      "beforeend",
      `<strong>Recommended list price · ${money(
        Number(meeting.price)
      )}</strong>`
    );
}
export function createOverview(report) {
  const pair = report.highlights.map((id) =>
    report.homes.find((h) => h.id === id)
  );
  const read = (url) =>
    fetch(url, { cache: "no-store", signal: AbortSignal.timeout?.(8000) })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
  const snapshot = read(endpoint(report.slug, "market")).then((data) =>
    validMarket(data) ? data : read("market.json")
  );
  let days = 90,
    scope = "size";
  const inputs = { sale: "", loan: "", costs: "", fee: "", credits: "" };
  function content() {
    return `<section class="wrap intro">
 <h2 class="title">${report.headline}</h2>
 <p class="scope">${report.address} · ${amount(
      report.size
    )} sq ft of living area</p>
 <div class="featured">${pair
   .map(
     (h) =>
       `<button data-home="${report.homes.indexOf(
         h
       )}" data-photo="3" aria-label="View photos of ${
         h.address
       }"><img src="images/${h.id}-3.webp" alt=""><span>${
         h.address
       }</span><strong>${money(h.sold)}</strong><small>${amount(
         h.area
       )} sq ft · ${h.days} days</small></button>`
   )
   .join("")}</div>
 <p data-note="overview" class="interpret"></p>
 <button class="pair-link" data-pair>Compare these homes <span>→</span></button>
 <section class="recap" aria-live="polite"></section>
 <div class="research"><p class="desc">Loading MLS PIN data…</p></div>
 <details class="strategy"><summary>Pricing strategy</summary><p class="interpret" data-note="strategy"></p>
 ${report.strategies
   .map(([title, id, explanation]) => {
     const home = report.homes.find((h) => h.id === id);
     return `<section class="option"><h3>${title}</h3><p>${explanation}</p><button data-select="${report.homes.indexOf(
       home
     )}">${home.address} · ${money(
       home.sold
     )} →</button><button class="estimate-link" data-estimate="${
       home.sold
     }">Estimate proceeds at this sale price</button></section>`;
   })
   .join("")}
 <p class="src">Figures above are closed sales. These examples illustrate the tradeoffs for each approach.</p></details>
 <details class="net"><summary>Estimated sale proceeds</summary>
 <p class="desc">Enter a sale price and your estimated deductions. Blank costs count as zero. These figures stay on this device and clear when you reload.</p>
 <div class="input-grid">${Object.entries({
   sale: "Sale price ($)",
   loan: "Loan payoff ($)",
   fee: "Total brokerage fee (%)",
   credits: "Seller credits ($)",
   costs: "Other closing costs ($)",
 })
   .map(
     ([k, label]) =>
       `<label>${label}<input type="text" inputmode="decimal" autocomplete="off" data-field="${k}" placeholder="${
         k === "sale" ? "Enter price" : "0"
       }"></label>`
   )
   .join("")}</div>
 <div class="net-line">Estimated net proceeds <output aria-live="polite"></output></div>
 <p class="src">Include transfer taxes, legal fees, adjustments and other deductions in closing costs. This estimate excludes income taxes. Confirm actual amounts with your closing attorney.</p>
 </details>
 <p class="src">${
   report.town
 } assessor · Living area may differ from MLS figures that include finished basements. The map shows five selected sales from ${
      report.mapPeriod
    }.</p>
 <p class="src">This report records visits, time viewed, property views and contact taps for ${
   report.agent
 }.</p></section>`;
  }
  function mount(main) {
    const panel = main.querySelector(".research");
    const fields = main.querySelectorAll("[data-field]");
    function update() {
      const values = Object.fromEntries(
        Object.entries(inputs).map(([k, v]) => {
          const val = v.trim().replace(/^\$\s*/, "");
          return [
            k,
            !v.trim()
              ? 0
              : /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(val)
              ? Number(val.replaceAll(",", ""))
              : NaN,
          ];
        })
      );
      const net = proceeds(values);
      main.querySelector(".net output").textContent =
        net === null ? (inputs.sale ? "Check amounts" : "—") : money(net);
    }
    fields.forEach((el) => {
      const k = el.dataset.field;
      el.value = inputs[k];
      el.oninput = () => {
        inputs[k] = el.value;
        update();
      };
    });
    update();
    main.querySelectorAll("[data-estimate]").forEach(
      (button) =>
        (button.onclick = () => {
          const field = main.querySelector("[data-field=sale]");
          inputs.sale = field.value = amount(Number(button.dataset.estimate));
          update();
          const target = main.querySelector(".net");
          target.open = true;
          target.scrollIntoView({ block: "start" });
        })
    );
    snapshot.then((data) => {
      if (!validMarket(data)) {
        panel.innerHTML =
          '<p class="desc">Market data is unavailable. Reload to try again.</p>';
        return;
      }
      const rows = marketRows(data),
        active = rows.filter((r) => r.active),
        contingent = rows.filter((r) => r.status === "CTG"),
        pending = rows.filter((r) => r.status === "UAG");
      const inBand = (n) => n >= report.low && n <= report.high;
      const sizeLabel =
        amount(report.areaMin) + "–" + amount(report.areaMax) + " sq ft";
      const priceLabel = money(report.low) + "–" + money(report.high);
      const competing = active.filter((r) => inBand(r.ask));
      const back = rows.filter((r) => r.previous?.length);
      const reduced = rows.filter((r) => r.original > r.ask);
      const out = rows.filter((r) => r.closed);
      panel.innerHTML = `<h2 class="title">${report.town} market activity</h2>
 <p class="scope">Single-family homes · MLS PIN · ${shortDate(data.asOf)}${
        data.asOf < today() ? " · Last available snapshot" : ""
      }</p>
 ${stats([
   ["For sale", active.length],
   ["Contingent", contingent.length],
   ["Pending", pending.length],
 ])}
 <p class="interpret">${
   competing.length === 0
     ? "No active listings were priced"
     : competing.length +
       " active listing" +
       (competing.length === 1 ? " was" : "s were") +
       " priced"
 } between ${money(report.low)} and ${money(report.high)}. ${
        active.filter((r) => r.days > 90).length
      } of ${
        active.length
      } active listings had been on the market for more than 90 days.</p>
 <details class="inventory"><summary>Current listings and asking prices</summary>
 <p class="desc">Pending and contingent prices are asking prices. Final terms are unknown until closing.</p>
 ${[...active, ...contingent, ...pending]
   .sort((a, b) => a.ask - b.ask)
   .map((x) => table([x]))
   .join("")}</details>
 <details class="sales" open><summary>Closed sales</summary>
 <div class="periods" role="group" aria-label="Sales period">${periods
   .map((n) => `<button data-days="${n}">${n} days</button>`)
   .join("")}</div>
 <label class="filter">Compare<select aria-label="Sales group"><option value="size">${sizeLabel} · all prices</option><option value="ask">Final list · ${priceLabel}</option><option value="town">All ${
        report.town
      } sales</option></select></label>
 <div class="results" aria-live="polite"></div>
 </details>
 <details><summary>Reductions and off-market listings</summary>
 <p class="desc">Previous 365 days. A withdrawn or expired listing may return to market under a different listing number.</p>
 <details><summary>Verified reductions (${
   reduced.length
 })</summary><p class="desc">Selected listings with confirmed original prices.</p>
 ${reduced
   .map(
     (r) =>
       `<p class="change">${text(r.address)} · ${money(r.original)} to ${money(
         r.ask
       )} · ${text(r.label)}</p>`
   )
   .join("")}</details>
 <details><summary>Relisted addresses (${
   back.length
 })</summary><p class="desc">Current listings with a separate canceled, withdrawn or expired record at the same address. Days may include earlier listing periods.</p>${back
        .map((r) => table([r, ...r.previous]))
        .join("")}</details>
 ${["WDN", "EXP", "CAN"]
   .map((s, i) =>
     list(
       ["Withdrawn", "Expired", "Canceled"][i],
       out.filter((r) => r.status === s)
     )
   )
   .join("")}</details>`;
      const buttons = panel.querySelectorAll("[data-days]"),
        select = panel.querySelector("select");
      select.value = scope;
      const results = panel.querySelector(".results");
      let expanded = false;
      function show() {
        const previous = results.querySelector("details");
        if (previous) expanded = previous.open;
        buttons.forEach((b) =>
          b.setAttribute("aria-pressed", +b.dataset.days === days)
        );
        const all = rows.filter((r) => r.sold && r.period <= days);
        const subset = all.filter((r) =>
          scope === "size" ? r.size : scope === "ask" ? inBand(r.ask) : true
        );
        const above = subset.filter((r) => r.sold > r.ask),
          below = subset.filter((r) => r.sold < r.ask);
        const price = median(subset.map((r) => r.sold));
        const matched = subset.filter((r) => r.address);
        results.innerHTML = `
 ${stats([
   ["Sold", subset.length],
   ["Avg. days", average(subset) ?? "—"],
   ["Median days", median(subset.map((r) => r.days)) ?? "—"],
 ])}
 <p class="interpret">${
   price
     ? "The median sale price was <b>" +
       money(price) +
       "</b>. Of these sales, " +
       above.length +
       " closed above the final asking price, " +
       (subset.length - above.length - below.length) +
       " at asking and " +
       below.length +
       " below."
     : "No sales matched these filters."
 }</p>
 ${
   above.length && below.length
     ? `<p class="desc">Average market time was ${duration(
         average(above)
       )} for sales above asking and ${duration(
         average(below)
       )} for sales below asking. These results do not establish how many offers a home received.</p>`
     : ""
 }
 <p class="src">MLS PIN off-market dates beginning ${shortDate(
   new Date(Date.parse(data.asOf) - days * 86400000).toISOString().slice(0, 10)
 )}. ${
          all.length
        } sales townwide. MLS living area may include finished space below grade.</p>
 ${
   matched.length
     ? list(
         "Sales within " + sizeLabel,
         matched.sort((a, b) => a.period - b.period || a.sold - b.sold)
       )
     : ""
 }`;
        const next = results.querySelector("details");
        if (next) next.open = expanded;
      }
      for (const b of buttons)
        b.onclick = () => {
          days = +b.dataset.days;
          show();
        };
      select.onchange = () => {
        scope = select.value;
        show();
      };
      show();
    });
  }
  return { content, mount };
}
