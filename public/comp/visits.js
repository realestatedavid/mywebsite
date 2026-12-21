export function endpoint(slug, action) {
  return (
    "/.netlify/functions/comp-watch?report=" +
    encodeURIComponent(slug) +
    "&action=" +
    action
  );
}

export function startVisit(slug) {
  if (new URLSearchParams(location.search).has("present") || !crypto.randomUUID)
    return () => {};
  let browser = crypto.randomUUID();
  try {
    const key = "visitor:" + slug;
    browser = localStorage.getItem(key) || browser;
    localStorage.setItem(key, browser);
  } catch {
    /* A private tab can still count this visit. */
  }
  const visit = {
    id: crypto.randomUUID(),
    browser,
    share: new URLSearchParams(location.search).get("share"),
    sequence: 0,
    texts: 0,
    views: {},
  };
  let since = document.hidden ? null : performance.now();
  let seen = !document.hidden;
  let visibleTime = 0;
  function send() {
    if (!document.hidden) seen = true;
    if (!seen) return;
    const now = performance.now();
    if (since !== null) visibleTime += now - since;
    since = document.hidden ? null : now;
    visit.sequence++;
    const body = JSON.stringify({
      ...visit,
      seconds: Math.floor(visibleTime / 1000),
    });
    fetch(endpoint(slug, "visit"), {
      method: "POST",
      body,
      keepalive: true,
    }).catch(() => {});
  }
  if (!document.hidden) send();
  document.addEventListener("visibilitychange", send);
  window.addEventListener("pagehide", send);
  setInterval(() => {
    if (!document.hidden) send();
  }, 20000);
  return (action, ...ids) => {
    if (action === "text") visit.texts++;
    for (const id of ids) {
      const stats = (visit.views[id] ??= {
        opens: 0,
        photos: 0,
        comparisons: 0,
      });
      stats[action]++;
    }
    send();
  };
}
