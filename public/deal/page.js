import { defaults, fields, parse, compute, money, verdict, show } from "./model.js";
import { track } from "./track.js";

const el = (id) => document.getElementById(id);
const main = ["price", "reno", "value", "rent"];
const hints = {
  price: "Include any assignment fee", reno: "All labor and materials",
  value: "Appraisal after the work", rent: "Total for all units",
};
const groups = {
  "Buying": ["deposit", "advance", "rehabFunded", "rate", "points", "lenderFees", "legal", "recording", "lenderTitle", "builderInsurance"],
  "Renovating": ["renoMonths", "refiMonths", "utilities", "drawFee", "taxRate"],
  "Refinancing": ["refiRate", "refiLtv", "minDscr", "refiPoints", "refiLender", "refiLegal", "insurance", "escrowMonths", "allowance"],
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
el("main").innerHTML = main.map(box).join("");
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
      <dl><div><dt>Cash to buy it</dt><dd>${money(r.toBuy)}</dd></div><div><dt>Most cash in at once</dt><dd>${money(r.peak)}</dd></div>
      <div><dt>Monthly cash flow after</dt><dd>${money(refi.cashFlow)}</dd></div><div><dt>Rent coverage (DSCR)</dt><dd>${refi.loan ? refi.dscr.toFixed(2) + "x" : "No loan"}</dd></div></dl></div>`
    : `<div class="answer"><p>Cash to buy it</p><p class="big">${money(r.toBuy)}</p><p>${hasReno ? "" : "Before any renovation loan. "}Add your ${missing.join(", ").replace(/, ([^,]*)$/, " and $1")} to see the ${hasReno ? "refinance" : "whole deal"}.</p></div>`;

  const buy = `<h2>1. Buy it</h2><p class="desc">The lender puts up ${money(r.initial)} at closing${hasReno ? ` and holds ${money(r.holdback)} for the renovation` : ""}.</p>
    <h3>Lock it up</h3>${rows([["Deposit with your offer", a.deposit, true]])}<p class="hint">I put down $10,000 too. It counts toward your cash at closing, it is not extra.</p>
    <h3>Closing day</h3>${rows([
      ["Down payment", r.down],
      [`Lender points (${a.points}% of the full loan)`, r.costs.points],
      ["Lender processing, valuation, courier", r.costs.lenderFees],
      ["Attorney, title search, plot plan", r.costs.legal],
      ["Title insurance", r.costs.title],
      ["Recording fees", r.costs.recording],
      ["First month of interest", r.firstInterest],
      ["Builder's risk insurance, one year", a.builderInsurance],
      ["Total cash to buy", r.toBuy, true],
      ["Deposit already paid", -a.deposit],
      [r.atClosing < 0 ? "Back to you at closing" : "Bring to closing", Math.abs(r.atClosing), true],
    ])}`;

  const fix = !hasReno ? "" : `<h2>2. Renovate it</h2><p class="desc">You pay for the work first. The lender pays you back after each stage is inspected, less a ${money(a.drawFee)} fee. Interest grows as more of the loan goes out.</p>
    <div class="timeline">${r.months.map((m) => `<div class="stage"><b><span>Month ${m.month} · ${m.working ? "Renovate" : "Rent and refinance"}</span><span>${money(m.invested)} in</span></b>${[
      m.work ? `Work ${money(m.work)}` : "",
      `Interest ${money(m.interest)}${m.prepaid ? " (paid at closing)" : ""}`,
      `Taxes and utilities ${money(m.holding)}`,
      m.back ? `Lender pays back ${money(m.back)}` : "",
    ].filter(Boolean).join(" · ")}</div>`).join("")}</div>
    ${rows([["Total hard money interest", r.interest], ["Most cash in at once", r.peak], ["Your cash in when you refinance", r.invested, true], ["Hard money loan to pay off", r.payoff, true]])}
    ${over ? `<p class="warn">This plan takes ${r.holdMonths} months. My hard money loan was 12 months, and an extension was up to the lender and cost more.</p>` : ""}
    <p class="hint">If the work costs more than your budget, the extra comes from you. This assumes no rent until you refinance.</p>`;

  const target = !hasReno || !need ? "" : `<div class="need"><h3>To get every dollar back</h3><p class="desc">You need both of these:</p>${rows([
      ["Appraisal of at least", need.value], ["Monthly rent of at least", need.rent]])}</div>`;

  const lend = !hasReno ? "" : !refi
    ? `<h2>3. Refinance it</h2><p class="desc">Add a finished value and monthly rent to see how much the bank would lend.</p>${target}`
    : `<h2>3. Refinance it</h2><p class="desc">The bank uses the smaller of two limits: a share of the appraisal, or the loan your rent can cover. ${refi.limit === "rent" ? "Your rent" : "Your appraisal"} is the limit here.</p>
    ${rows([[`Appraisal limit (${a.refiLtv}% of value)`, refi.byValue], [`Rent limit (${a.minDscr.toFixed(2)}x coverage)`, refi.byRent], ["New loan", refi.loan, true],
      ["Pay off hard money", -r.payoff], ["Refinance points", -refi.points], ["Appraisal, rent report, underwriting", -a.refiLender],
      ["Attorney, title, recording, payoff", -a.refiLegal], ["Tax and insurance set aside", -refi.escrow],
      [refi.back < 0 ? "You need to bring" : "Cash back to you", Math.abs(refi.back), true],
      [refi.left < 0 ? "Extra beyond what you put in" : "Still in the deal", Math.abs(refi.left), true]])}
    ${target}
    <p class="hint">Ask the refinance lender two things early: how long you must own it before they use the new value, and how much you must keep in the bank. Two to six months of payments is common${refi.loan ? `, or ${money(refi.housing * 2)} to ${money(refi.housing * 6)} here` : ""}.</p>
    <h2>4. Keep it</h2><p class="desc">What each month looks like after the refinance.</p>
    ${rows([["Rent", a.rent], ["New mortgage payment", -refi.principalInterest], ["Property taxes", -refi.tax], ["Insurance", -refi.insurance],
      ["Rent minus the full payment", refi.afterMortgage, true], [`Vacancy and repairs (${a.allowance}%)`, -refi.reserve], ["Monthly cash flow", refi.cashFlow, true]])}
    ${refi.cashFlow < 0 ? `<p class="warn">At these numbers the property costs you ${money(-refi.cashFlow)} a month to keep.</p>` : ""}`;

  el("plan").innerHTML = buy + fix + lend;

  const you = (n, ok = true) => (ok ? money(n) : "Add yours");
  el("lynn").innerHTML = `<h2>My deal in Lynn</h2><p class="desc">9 Audubon Park. I closed October 14, 2026. The renovation is still going and I have not refinanced yet.</p>
    <table><thead><tr><th scope="col"></th><th scope="col">Mine</th><th scope="col">Yours</th></tr></thead><tbody>${[
      ["Purchase price", "Mine includes a $43,000 assignment fee", 390000, you(a.price)],
      ["Deposit", "", 10000, you(a.deposit)],
      ["Full loan", "80% of the price plus renovation", 382500, you(r.loan, hasReno)],
      ["Renovation money in the loan", "", 70500, you(r.holdback, hasReno)],
      ["Points and closing fees", "", 9770, you(r.fees, hasReno)],
      ["Cash to buy", "Mine includes the deposit, but not insurance", 90831, you(r.toBuy, hasReno)],
      ["Hard money rate", "Interest only, on money sent out", "10.5%", a.rate + "%"],
      ["Finished value", "Mine is the lender's estimate", 575000, you(a.value ?? 0, a.value != null)],
      ["Renovation cost", "Mine is spent through December 26", 66078, you(a.reno ?? 0, hasReno)],
      ["Hard money interest", "Mine is through December 26", 7071, you(r.interest, hasReno)],
    ].map(([k, n, mine, yours]) => `<tr><th scope="row">${k}${n ? `<small>${n}</small>` : ""}</th><td>${typeof mine === "number" ? money(mine) : mine}</td><td>${yours}</td></tr>`).join("")}</tbody></table>
    <h3>How mine went</h3><div class="timeline">${[
      ["Sept 21", "Signed the contract, with $10,000 down"],
      ["Sept 29", "Lender's loan terms"],
      ["Oct 14", "Closed. Lender put in $312,000"],
      ["Nov 4 to Dec 22", "Four paybacks for finished work: $7,000, $11,000, $8,500 and $20,500"],
      ["Dec 26", "About $472,900 total so far, including the purchase, fees, work and interest"],
    ].map(([d, t]) => `<div class="stage"><b>${d}</b>${t}</div>`).join("")}</div>
    <p class="hint">Purchase and fee figures are from the settlement statement prepared for my closing.</p>`;

  const lines = main.map((k) => `${fields[k][0]}: ${show(k, inputs[k])}`);
  if (done) lines.push(`${v.title}: ${money(v.amount)}`);
  const body = "Hi David, my Randolph numbers:\n" + lines.join("\n");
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
