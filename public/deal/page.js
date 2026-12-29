import { defaults, fields, parse, compute, money, verdict, show } from "./model.js";
import { track } from "./track.js";

const el = (id) => document.getElementById(id);
const main = ["price", "reno", "value", "rent"];
const time = ["renoMonths", "refiMonths"];
const hints = {
  price: "Including any assignment fee", reno: "Labor and materials",
  value: "Appraised value after renovation", rent: "All units combined",
};
const groups = {
  "Purchase": ["deposit", "advance", "rehabFunded", "rate", "points", "lenderFees", "legal", "recording", "lenderTitle", "builderInsurance"],
  "Renovation": ["utilities", "drawFee", "taxRate"],
  "Refinance": ["refiRate", "refiLtv", "minDscr", "refiPoints", "refiLender", "refiLegal", "insurance", "escrowMonths", "allowance"],
};
const saveKey = "deal:andrew-randolph";
const inputs = { ...defaults };
try {
  const saved = JSON.parse(localStorage.getItem(saveKey)) || {};
  for (const k of Object.keys(defaults)) {
    const n = saved[k] === null ? null : parse(k, saved[k]);
    if (n !== undefined && k in saved) inputs[k] = n;
  }
} catch {
  /* Start with the standard numbers. */
}
const tracker = track({ ...inputs });

const text = (n) => (n == null ? "" : n.toLocaleString("en-US", { maximumFractionDigits: 3 }));
const box = (name) => {
  const [label, unit] = fields[name];
  return `<div><label for="${name}">${label}</label><div class="field">${unit === "$" ? "<span>$</span>" : ""}<input id="${name}" name="${name}" inputmode="decimal" autocomplete="off" aria-describedby="${name}-hint" value="${text(inputs[name])}">${unit === "$" ? "" : `<span>${unit}</span>`}</div><p class="hint" id="${name}-hint">${hints[name] || ""}</p></div>`;
};
el("main").innerHTML = [...main, ...time].map(box).join("");
el("more").innerHTML = Object.entries(groups)
  .map(([title, names]) => `<h3>${title}</h3><div class="grid">${names.map(box).join("")}</div>`).join("");

const rows = (list) => `<dl class="rows">${list.map(([k, v, sum]) =>
  `<div${sum ? ' class="sum"' : ""}><dt>${k}</dt><dd>${typeof v === "number" ? money(v) : v}</dd></div>`).join("")}</dl>`;

function render() {
  const r = compute(inputs);
  const { a, need, refi } = r;
  const v = verdict(r);
  const hasReno = inputs.reno != null;
  const done = hasReno && v;
  const missing = main.filter((k) => inputs[k] == null).map((k) => fields[k][0].toLowerCase());
  const over = r.holdMonths > 12;

  el("answer").innerHTML = done
    ? `<div class="answer${v.good ? " good" : ""}"><p>${v.title}</p><p class="big">${money(v.amount)}</p><p>${v.text}</p>
      <dl><div><dt>Cash to purchase</dt><dd>${money(r.toBuy)}</dd></div><div><dt>Peak cash invested</dt><dd>${money(r.peak)}</dd></div>
      <div><dt>Interest before refinance</dt><dd>${money(r.interest)}</dd></div><div><dt>Est. refinance cost</dt><dd>${money(r.refiCost)}</dd></div>
      <div><dt>Monthly cash flow</dt><dd>${money(refi.cashFlow)}</dd></div><div><dt>DSCR</dt><dd>${refi.loan ? refi.dscr.toFixed(2) + "x" : "No loan"}</dd></div></dl></div>`
    : `<div class="answer"><p>Cash to purchase</p><p class="big">${money(r.toBuy)}</p><p>${hasReno ? "" : "Excludes renovation financing. "}Enter the ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")} to complete the estimate.</p></div>`;

  const buy = `<h2>1. Purchase</h2><p class="desc">The lender funds ${money(r.initial)} at closing${hasReno ? ` and holds ${money(r.holdback)} for renovation` : ""}.</p>
    ${rows([
      ["Down payment", r.down],
      [`Lender points (${a.points}% of total loan)`, r.costs.points],
      ["Lender processing, appraisal, courier", r.costs.lenderFees],
      ["Attorney, title search, plot plan", r.costs.legal],
      ["Title insurance", r.costs.title],
      ["Recording fees", r.costs.recording],
      ["First month of interest", r.firstInterest],
      ["Builder's risk insurance (1 year)", a.builderInsurance],
      ["Total cash to purchase", r.toBuy, true],
      ["Deposit paid with offer", -a.deposit],
      [r.atClosing < 0 ? "Refund at closing" : "Due at closing", Math.abs(r.atClosing), true],
    ])}<p class="hint">The deposit is credited toward the total.</p>`;

  const fix = !hasReno ? "" : `<h2>2. Renovation</h2><p class="desc">You pay for the work, then the lender reimburses each completed stage, less a ${money(a.drawFee)} draw fee. Interest is charged monthly on the balance drawn.</p>
    <div class="timeline">${r.months.map((m) => `<div class="stage"><b><span>Month ${m.month} · ${m.working ? "Renovation" : "Lease and refinance"}</span><span>${money(m.invested)} invested</span></b>${[
      m.work ? `Work ${money(m.work)}` : "",
      `Interest ${money(m.interest)}${m.prepaid ? " (paid at closing)" : ""}`,
      `Taxes and utilities ${money(m.holding)}`,
      m.back ? `Reimbursed ${money(m.back)}` : "",
    ].filter(Boolean).join(" · ")}</div>`).join("")}</div>
    <h3>Interest over ${r.holdMonths} month${r.holdMonths === 1 ? "" : "s"} at ${a.rate}%</h3>
    ${rows([["On the purchase loan", r.purchaseInterest], ["On renovation draws", r.drawInterest], ["Total interest before refinance", r.interest, true]])}
    <h3>At refinance</h3>
    ${rows([["Peak cash invested", r.peak], ["Total cash invested", r.invested, true], ["Hard money payoff", r.payoff, true]])}
    ${over ? `<p class="warn">This timeline is ${r.holdMonths} months. A 12-month hard money loan would need an extension, which requires lender approval and added fees.</p>` : ""}
    <p class="hint">Assumes no rental income before the refinance. Cost overruns are paid in cash.</p>`;

  const target = !hasReno || !need ? "" : `<div class="need"><h3>Required for full cash recovery</h3>${rows([
      ["Minimum appraisal", need.value], ["Minimum monthly rent", need.rent]])}<p class="hint">Both are required.</p></div>`;

  const cost = `<h3>Estimated refinance cost</h3>${rows([
      [`Lender points (${a.refiPoints}%)`, r.refiPointsCost],
      ["Appraisal, rent report, underwriting", a.refiLender],
      ["Attorney, title, recording, payoff", a.refiLegal],
      ["Total refinance cost", r.refiCost, true]])}${refi ? "" : `<p class="hint">Based on a new loan of ${money(r.payoff)}, the hard money payoff.</p>`}`;

  const lend = !hasReno ? "" : !refi
    ? `<h2>3. Refinance</h2><p class="desc">Enter the finished value and monthly rent to calculate the new loan.</p>${cost}${target}`
    : `<h2>3. Refinance</h2><p class="desc">The new loan is the lower of the appraisal limit and the rent limit. This deal is limited by ${refi.limit === "rent" ? "rent" : "the appraisal"}.</p>
    ${rows([[`Appraisal limit (${a.refiLtv}% LTV)`, refi.byValue], [`Rent limit (${a.minDscr.toFixed(2)}x DSCR)`, refi.byRent], ["New loan", refi.loan, true]])}
    ${cost}
    <h3>Cash at refinance</h3>
    ${rows([["New loan", refi.loan], ["Hard money payoff", -r.payoff], ["Refinance cost", -r.refiCost], ["Tax and insurance escrow", -refi.escrow],
      [refi.back < 0 ? "Due at refinance" : "Cash returned", Math.abs(refi.back), true],
      [refi.left < 0 ? "Cash above your investment" : "Cash remaining in the deal", Math.abs(refi.left), true]])}
    ${target}
    <p class="hint">Confirm the lender's minimum ownership period and cash reserves. Reserves are commonly two to six months of payments${refi.loan ? `, or ${money(refi.housing * 2)} to ${money(refi.housing * 6)}` : ""}.</p>
    <h2>4. Monthly cash flow</h2><p class="desc">After the refinance.</p>
    ${rows([["Rent", a.rent], ["Principal and interest", -refi.principalInterest], ["Property taxes", -refi.tax], ["Insurance", -refi.insurance],
      ["Rent after mortgage payment", refi.afterMortgage, true], [`Vacancy and repairs (${a.allowance}%)`, -refi.reserve], ["Monthly cash flow", refi.cashFlow, true]])}
    ${refi.cashFlow < 0 ? `<p class="warn">Monthly shortfall of ${money(-refi.cashFlow)}.</p>` : ""}`;

  el("plan").innerHTML = buy + fix + lend;

  const you = (n, ok = true) => (ok ? money(n) : "Not entered");
  el("lynn").innerHTML = `<h2>Reference deal: Lynn</h2><p class="desc">9 Audubon Park, purchased by David on October 14, 2026. Renovation is in progress. Not yet refinanced.</p>
    <table><thead><tr><th scope="col"></th><th scope="col">Lynn</th><th scope="col">Randolph</th></tr></thead><tbody>${[
      ["Purchase price", "Lynn includes a $43,000 assignment fee", 390000, you(a.price)],
      ["Deposit", "", 10000, you(a.deposit)],
      ["Total loan", "Purchase and renovation", 382500, you(r.loan, hasReno)],
      ["Renovation financing", "", 70500, you(r.holdback, hasReno)],
      ["Points and closing fees", "", 9770, you(r.fees, hasReno)],
      ["Cash to purchase", "Includes deposit. Lynn excludes insurance", 90831, you(r.toBuy, hasReno)],
      ["Hard money rate", "Interest only, on funds drawn", "10.5%", a.rate + "%"],
      ["Finished value", "Lynn is the lender's estimate", 575000, you(a.value ?? 0, a.value != null)],
      ["Renovation cost", "Lynn is through December 26", 66078, you(a.reno ?? 0, hasReno)],
      ["Hard money interest", "Lynn is through December 26", 7071, you(r.interest, hasReno)],
    ].map(([k, n, mine, yours]) => `<tr><th scope="row">${k}${n ? `<small>${n}</small>` : ""}</th><td>${typeof mine === "number" ? money(mine) : mine}</td><td>${yours}</td></tr>`).join("")}</tbody></table>
    <h3>Lynn timeline</h3><div class="timeline">${[
      ["Sept 21", "Contract signed, $10,000 deposit"],
      ["Sept 29", "Loan terms issued"],
      ["Oct 14", "Closed. Lender funded $312,000"],
      ["Nov 4 to Dec 22", "Four renovation draws: $7,000, $11,000, $8,500 and $20,500"],
      ["Dec 26", "Total project cost to date: about $472,900"],
    ].map(([d, t]) => `<div class="stage"><b>${d}</b>${t}</div>`).join("")}</div>
    <p class="hint">Purchase and fee figures are from the settlement statement prepared for closing.</p>`;

  const lines = main.map((k) => `${fields[k][0]}: ${show(k, inputs[k])}`);
  if (done) lines.push(`${v.title}: ${money(v.amount)}`);
  const body = "Hi David, here are my Randolph numbers:\n" + lines.join("\n");
  for (const link of document.querySelectorAll(".text"))
    link.href = "sms:+17816001231?&body=" + encodeURIComponent(body);
}

const committed = { ...inputs };
function save() {
  try { localStorage.setItem(saveKey, JSON.stringify(inputs)); } catch { /* Not saved in a private tab. */ }
}
function read(input) {
  const name = input.name;
  let n = parse(name, input.value);
  if (n === null && !main.slice(1).includes(name)) n = undefined;
  const wrap = input.closest(".field").parentElement;
  wrap.classList.toggle("bad", n === undefined);
  input.setAttribute("aria-invalid", n === undefined);
  const hint = el(name + "-hint");
  const [, , min, max] = fields[name];
  hint.className = n === undefined ? "hint error" : "hint";
  hint.textContent = n === undefined
    ? `Enter ${min.toLocaleString("en-US")} to ${max.toLocaleString("en-US")}` : hints[name] || "";
  return n;
}
function commit(name) {
  if (committed[name] === inputs[name]) return;
  committed[name] = inputs[name];
  save();
  tracker.change(name, inputs[name], { ...inputs });
}
const timers = {};
document.addEventListener("input", (e) => {
  const input = e.target;
  if (!(input.name in fields)) return;
  clearTimeout(timers[input.name]);
  const n = read(input);
  if (n === undefined) return;
  inputs[input.name] = n;
  render();
  // Saves even if the page is closed with the keyboard still open.
  timers[input.name] = setTimeout(() => commit(input.name), 1200);
});
document.addEventListener("focusout", (e) => {
  const input = e.target;
  if (!(input.name in fields)) return;
  clearTimeout(timers[input.name]);
  if (read(input) === undefined) return;
  input.value = text(inputs[input.name]);
  commit(input.name);
});
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.name in fields) e.target.blur(); });
el("reset").onclick = () => {
  for (const name of Object.values(groups).flat()) {
    inputs[name] = defaults[name];
    el(name).value = text(inputs[name]);
    read(el(name));
    commit(name);
  }
  render();
};
for (const link of document.querySelectorAll(".text")) link.addEventListener("click", () => tracker.text());
render();
