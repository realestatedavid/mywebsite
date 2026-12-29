import { fields, defaults, compute, verdict, money, show } from "./model.js";
import { endpoint } from "./track.js";
const el = (id) => document.getElementById(id);
const duration = (s) => (s >= 60 ? Math.floor(s / 60) + "m " : "") + (s % 60) + "s";
const when = (t) => new Date(t).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
const clock = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit" });
const main = ["price", "reno", "value", "rent"];
const row = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;

const storageKey = "andrew-randolph-private";
let key = location.hash.slice(1), share;
try {
  if (key) sessionStorage.setItem(storageKey, key);
  else key = sessionStorage.getItem(storageKey);
  history.replaceState(null, "", location.pathname);
} catch {
  /* The key in the address still works for this load. */
}

async function refresh() {
  el("status").textContent = "Loading activity…";
  try {
    const r = await fetch(endpoint("dashboard"), { headers: { "x-report-key": key }, cache: "no-store" });
    if (r.status === 401) throw Error("Open the private link to unlock activity.");
    if (!r.ok) throw Error("Could not load activity. Please retry.");
    const data = await r.json();
    share = data.share;
    draw(data.visits);
    document.querySelector("section").hidden = false;
    el("status").textContent = "Updated " + clock(Date.now());
  } catch (e) {
    el("status").textContent = e.message;
  }
}

function draw(visits) {
  // Someone else opening the plain page should not replace Andrew's numbers.
  const from = visits.filter((v) => v.andrewLink);
  const latest = from.find((v) => v.changes.length) || from[0];
  if (!latest) el("latest").innerHTML = '<p class="desc">Andrew has not opened the link yet.</p>';
  else {
    const r = compute(latest.inputs);
    const v = latest.inputs.reno != null && verdict(r);
    const changed = Object.keys(defaults).filter((k) => !main.includes(k) && latest.inputs[k] != null && latest.inputs[k] !== defaults[k]);
    el("latest").innerHTML = `<p class="desc">${when(latest.updated)}</p><dl class="rows">${
      main.map((k) => row(fields[k][0], show(k, latest.inputs[k]))).join("")}${
      changed.map((k) => row(fields[k][0], show(k, latest.inputs[k]))).join("")}</dl>
      <h3>What the calculator showed</h3><dl class="rows">${row("Cash to purchase", money(r.toBuy)) + (latest.inputs.reno != null ? row("Interest before refinance", money(r.interest)) + row("Estimated refinance cost", money(r.refiCost)) : "")}${
      v ? row(v.title, money(v.amount)) + row("Limited by", r.refi.limit === "rent" ? "Rent" : "Appraisal") + row("Monthly cash flow", money(r.refi.cashFlow)) : row("Refinance", "Not filled in yet")}</dl>`;
  }
  const people = [...new Set(visits.map((v) => v.browser))].reverse();
  const sum = (f) => visits.reduce((n, v) => n + v[f], 0);
  el("totals").innerHTML = `<dl class="facts"><div><dt>Visits</dt><dd>${visits.length}</dd></div><div><dt>Devices</dt><dd>${people.length}</dd></div><div><dt>Time</dt><dd>${duration(sum("seconds"))}</dd></div><div><dt>Text taps</dt><dd>${sum("texts")}</dd></div></dl>`;
  el("visits").innerHTML = visits.map((v) => `<div class="visit"><b>${v.andrewLink ? "Andrew's link" : "Plain page"} · ${when(v.started)}</b>
    <p class="hint">Device ${people.indexOf(v.browser) + 1} · ${duration(v.seconds)} on screen · IP ${v.ip || "unavailable"}${v.texts ? " · tapped Text David" : ""}</p>
    ${v.changes.length ? `<ul class="log">${v.changes.map((c) => `<li><span>${fields[c.name][0]}: <b>${show(c.name, c.value)}</b></span><time>${clock(v.started + c.at * 1000)}</time></li>`).join("")}</ul>` : '<p class="hint">Looked, did not change any numbers.</p>'}</div>`).join("") || '<p class="desc">No visits yet.</p>';
}

el("refresh").onclick = refresh;
el("copy").onclick = async () => {
  const link = new URL("../?share=" + share, location.href).href;
  try {
    await navigator.clipboard.writeText(link);
    el("status").textContent = "Andrew's link copied.";
  } catch {
    el("status").textContent = link;
  }
};
if (key) refresh();
