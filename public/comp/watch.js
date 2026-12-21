import { review } from "./review.js";
import { endpoint } from "./visits.js";

const el = (id) => document.getElementById(id);
const duration = (s) => Math.floor(s / 60) + "m " + (s % 60) + "s";
const total = (rows, field) =>
  rows.reduce((n, row) => n + (row?.[field] || 0), 0);

export function watch(report, initialNotes) {
  const storageKey = report.slug + "-private";
  let key = location.hash.slice(1);
  try {
    if (key) sessionStorage.setItem(storageKey, key);
    else key = sessionStorage.getItem(storageKey);
    history.replaceState(null, "", location.pathname);
  } catch {}
  if (!key) return;
  let version, sellerShare;
  async function request(action, body) {
    const r = await fetch(endpoint(report.slug, action), {
      headers: { "x-report-key": key },
      method: body ? "POST" : "GET",
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
    });
    if (r.status === 401)
      throw Error("Open the private link to unlock activity.");
    if (r.status === 409)
      throw Error(
        "Another change was saved. Reload to see the latest notes before editing."
      );
    if (!r.ok) throw Error("Could not reach the report. Please retry.");
    return r.json();
  }
  async function refresh() {
    el("status").textContent = "Loading activity…";
    try {
      const dashboard = await request("dashboard");
      sellerShare = dashboard.sellerShare;
      const { visits } = dashboard;
      const seller = visits.filter((v) => v.sellerLink);
      el("seller").textContent = seller.length
        ? "Seller link · " +
          seller.length +
          (seller.length === 1 ? " visit" : " visits") +
          " · " +
          duration(total(seller, "seconds")) +
          " visible"
        : "No seller link visits yet.";
      const browsers = new Set(visits.map((v) => v.browser));
      const texts = total(visits, "texts");
      el("totals").innerHTML = `<dl class="facts"><div><dt>Visits</dt><dd>${
        visits.length
      }</dd></div>
     <div><dt>Browsers</dt><dd>${
       browsers.size
     }</dd></div><div><dt>Text taps</dt><dd>${texts}</dd></div></dl>
     <p class="desc">${duration(total(visits, "seconds"))} visible · ${
       visits.length - browsers.size
     } return visits. A browser can be shared. Text taps count link opens.</p>`;
      el("homes").innerHTML = report.homes
        .map((h) => {
          const stats = visits.map((v) => v.views[h.id]);
          return `<div class="listing"><img src="../images/${
            h.id
          }-1.webp" alt=""><span><b>${h.address}</b>
       <small>${total(stats, "opens")} views · ${total(
         stats,
         "photos"
       )} photo views<br>${total(
         stats,
         "comparisons"
       )} comparisons</small></span></div>`;
        })
        .join("");
      el("recent").replaceChildren();
      if (!visits.length) el("recent").textContent = "No visits yet.";
      const ids = [...browsers].reverse();
      for (const v of visits.slice(0, 30)) {
        const line = document.createElement("p");
        const seen = report.homes
          .filter((h) => v.views[h.id])
          .map((h) => h.address);
        line.textContent = `${v.sellerLink ? "Seller link" : "Direct"} · Browser ${ids.indexOf(v.browser) + 1} · ${new Date(
          v.started
        ).toLocaleString("en-US", {
          dateStyle: "short",
          timeStyle: "short",
        })} · ${duration(v.seconds)} · ${seen.join(", ") || "Overview"} · IP ${v.ip || "unavailable"}`;
        el("recent").append(line);
      }
      el("status").textContent = "Updated " + new Date().toLocaleTimeString();
      return true;
    } catch (e) {
      el("status").textContent = e.message;
      return false;
    }
  }
  async function init() {
    if (!(await refresh())) return;
    document.querySelector("section").hidden = false;
    try {
      review(report, request);
      const data = await request("notes");
      version = data.version;
      const titles = {
        overview: "Street comparison",
        strategy: "Pricing strategy",
        comparison: report.homes
          .slice(0, 2)
          .map((h) => h.address)
          .join(" and "),
      };
      for (const h of report.homes) titles[h.id] = h.address;
      for (const id of [
        "overview",
        "strategy",
        "comparison",
        ...report.homes.map((h) => h.id),
      ]) {
        const label = document.createElement("label");
        label.textContent = titles[id];
        const field = document.createElement("textarea");
        field.name = id;
        field.required = true;
        field.maxLength = 900;
        field.value = data.notes[id] ?? initialNotes[id];
        label.append(field);
        el("fields").append(label);
      }
    } catch {
      el("editor").hidden = true;
      el("status").textContent = "Reload to try loading the notes again.";
    }
  }
  el("refresh").onclick = refresh;
  el("copy").onclick = async () => {
    const url = new URL("../", location.href);
    if (sellerShare) url.searchParams.set("share", sellerShare);
    const link = url.href;
    try {
      await navigator.clipboard.writeText(link);
      el("status").textContent = "Seller link copied.";
    } catch {
      el("status").textContent = link;
    }
  };
  document.querySelector("form").onsubmit = async (e) => {
    e.preventDefault();
    const form = e.target;
    const notes = Object.fromEntries(new FormData(form));
    if (!Object.keys(notes).length) return;
    const submit = form.querySelector("button");
    submit.disabled = true;
    el("result").textContent = "Saving…";
    try {
      const saved = await request("notes", { notes, version });
      version = saved.version;
      el("result").textContent =
        "Saved. Reopen the seller page to see your changes.";
    } catch (e) {
      el("result").textContent = e.message;
    } finally {
      submit.disabled = false;
    }
  };
  init();
}
