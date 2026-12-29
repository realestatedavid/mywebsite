import { fields } from "./model.js";
export const endpoint = (action) =>
  "/.netlify/functions/deal-watch?deal=andrew-randolph&action=" + action;

export function track(inputs) {
  const query = new URLSearchParams(location.search);
  if (query.has("present") || !crypto.randomUUID) return { change() {}, text() {} };
  let browser = crypto.randomUUID();
  try {
    browser = localStorage.getItem("visitor:andrew-randolph") || browser;
    localStorage.setItem("visitor:andrew-randolph", browser);
  } catch {
    /* A private tab still counts as a visit. */
  }
  const names = Object.keys(fields);
  const visit = { id: crypto.randomUUID(), browser, share: query.get("share"),
    sequence: 0, texts: 0, inputs, changes: [] };
  const opened = performance.now();
  let since = document.hidden ? null : opened;
  let seen = !document.hidden;
  let visible = 0, timer;
  function send() {
    clearTimeout(timer);
    if (!document.hidden) seen = true;
    if (!seen) return;
    const now = performance.now();
    if (since !== null) visible += now - since;
    since = document.hidden ? null : now;
    visit.sequence++;
    fetch(endpoint("visit"), {
      method: "POST", keepalive: true,
      body: JSON.stringify({ ...visit, seconds: Math.floor(visible / 1000) }),
    }).catch(() => {});
  }
  if (!document.hidden) send();
  document.addEventListener("visibilitychange", send);
  window.addEventListener("pagehide", send);
  setInterval(() => { if (!document.hidden) send(); }, 20000);
  return {
    // Numbers are recorded when the box is finished, not on every keystroke.
    change(name, value, all) {
      visit.inputs = all;
      visit.changes.push([names.indexOf(name), value,
        Math.floor((performance.now() - opened) / 1000)]);
      visit.changes = visit.changes.slice(-300);
      clearTimeout(timer);
      timer = setTimeout(send, 600);
    },
    text() { visit.texts++; send(); },
  };
}
