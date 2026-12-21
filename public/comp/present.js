import { endpoint, startVisit } from "./visits.js";
const money = (value) => "$" + value.toLocaleString("en-US");
const photo = (home, n = 1) => `images/${home.id}-${n}.webp`;
const svg = (path) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const house = svg("M3 10 12 3l9 7v11H15v-7H9v7H3z");
const arrow = svg("M4 12h16m-7-7 7 7-7 7");
const mapIcon = svg("m3 5 6-2 6 2 6-2v16l-6 2-6-2-6 2zm6-2v16m6-14v16");
const message = svg(
  "M21 11.5a9 8.5 0 0 1-9 8.5 10 10 0 0 1-4.1-.9L3 21l1.5-4.8A8 8 0 0 1 3 11.5a9 8.5 0 0 1 18 0Z M8 11.5h.1m3.9 0h.1m3.9 0h.1"
);
const note = (key, title = "David’s take") =>
  `<div class="note"><h3>${title}</h3><p data-note="${key}"></p></div>`;
const row = (name, a, b) =>
  `<div class="r"><span>${name}</span><b>${a}</b><b>${b}</b></div>`;
const facts = (h) =>
  `${h.beds} beds · ${h.baths} baths · ${h.area.toLocaleString(
    "en-US"
  )} sq ft · ${h.days} days on market`;
const position = ([x, y]) => `left:${50 + x / 6}%;top:${50 + y / 5.1}%`;
const compact = (price) =>
  "$" + (price / 1000000).toFixed(price % 10000 >= 500 ? 3 : 2) + "M";

export function present(report, initialNotes) {
  const main = document.querySelector("main");
  for (const asset of ["aerial", "streets"])
    main.style.setProperty(
      "--" + asset,
      'url("' + new URL("images/" + asset + ".webp", location.href).href + '")'
    );
  const homes = report.homes;
  const notes = { ...initialNotes };
  const track = startVisit(report.slug);
  let pair = [0, 1];
  let selected = 0;
  const page = () =>
    ["map", "list", "compare"].includes(location.hash.slice(1))
      ? location.hash.slice(1)
      : "cover";
  const fillNotes = () =>
    main.querySelectorAll("[data-note]").forEach((p) => {
      p.textContent = notes[p.dataset.note];
    });
  fetch(endpoint(report.slug, "notes"))
    .then((r) => r.json())
    .then((result) => {
      Object.assign(notes, result.notes);
      fillNotes();
    })
    .catch(() => {});
  function footer(target, label) {
    return `<footer class="bar"><a class="contact" href="sms:${report.phone}" aria-label="Text ${report.agent}">${message}${report.agent}</a>
   <a class="btn" href="#${target}">${label}${arrow}</a></footer>`;
  }
  function overview() {
    const average = Math.round(
      report.sales.reduce((sum, s) => sum + s[2], 0) / report.sales.length
    );
    const marketRows = (rows) =>
      rows
        .map(([address, price, days]) =>
          row(address, money(price), days + " days")
        )
        .join("");
    return `<header class="cover"><div class="shade"></div><span class="pin house">${house}</span>
   <a class="all-photos" href="#map">${mapIcon}View map</a>
   <div class="cover-text"><div class="wrap"><div class="tags"><span class="tag">Market analysis</span><span class="tag soft">${
     report.date
   }</span></div>
   <h1>${report.address}</h1><p class="addr">${
      report.location
    }</p></div></div><span class="credit">Imagery © Esri, Maxar</span></header>
   <section class="wrap intro"><div class="section-head"><h2 class="title">Your competition</h2><span>Last 60 days</span></div>
   <p class="scope">${report.scope}</p>
   <dl class="facts"><div><dt>For sale</dt><dd>${
     report.active
   }</dd></div><div><dt>Homes sold</dt><dd>${
      report.sales.length
    }</dd></div><div><dt>Avg. days listed</dt><dd>${average}</dd></div></dl>
   ${note("overview")}<p class="src">Source · MLS PIN, ${report.date}</p>
   ${note("strategy", "Pricing strategy")}
   <details><summary>Sales in this price range</summary><div class="market">${marketRows(
     report.sales
   )}</div></details>
   <details><summary>All active listings in ${report.town}</summary><p class="desc">${
     report.market
   }</p><div class="market">${marketRows(report.inventory)}</div></details>
   <p class="src">${report.address} · ${report.size.toLocaleString(
      "en-US"
    )} sq ft of living area per the ${report.town} assessor. Condition and room layout to be confirmed during the walkthrough.</p>
   <p class="src">This report records visits, time viewed, property views and contact taps for ${report.agent}.</p></section>
   ${footer("map", "Explore comps")}`;
  }
  function header(view) {
    const compare = view === "compare";
    return `<div class="top"><a href="#${
      compare ? "map" : "cover"
    }" aria-label="Back to ${compare ? "map" : "overview"}">${arrow}${
      report.address
    }</a>
   <span>${compare ? "03" : "02"} &nbsp;/&nbsp; 03</span></div>
   <div class="view-tools"><div class="section-head"><h2 class="title">${
     compare ? "Side by side" : "Comparable homes"
   }</h2></div>
   <nav class="seg" aria-label="View sales">${["map", "list", "compare"]
     .map(
       (id, i) =>
         `<button data-page="${id}" aria-pressed="${view === id}">${
           [mapIcon + " Map", "List", "Compare"][i]
         }</button>`
     )
     .join("")}</nav></div>`;
  }
  function listing() {
    const h = homes[selected];
    return `<div class="selected-home"><div class="photos">${[1, 2, 3]
      .map(
        (n) =>
          `<button data-home="${selected}" data-photo="${n}" aria-label="Open photo ${n} of ${
            h.address
          }"><img src="${photo(h, n)}" alt=""></button>`
      )
      .join("")}
   <span class="status">Sold · ${h.month}</span><span class="quantity">${
      h.photos
    } photos</span></div>
   <div class="prop"><span>${h.address}</span><span>${money(
      h.sold
    )}</span></div>
   <p class="desc">${facts(h)}</p>
   <p class="src">MLS PIN #${h.id} · Selected sales, ${report.mapPeriod}</p></div>
   <div class="analysis">${note(h.id)}
   <div class="table">${row(
     "Final ask",
     money(h.ask),
     h.sold > h.ask ? "Above ask" : "Below ask"
   )}
   ${row("Sale price", money(h.sold), money(Math.abs(h.sold - h.ask)))}</div></div>`;
  }
  function mapView() {
    return `<div class="map-layout"><div class="street"><div class="basemap">
   ${homes
     .map(
       (h, i) =>
         `<button class="pin ${i === selected ? "dark" : ""} ${
           h.neighbor ? "neighbor" : h.south ? "south" : ""
         }" style="${position(h.point)}" data-select="${i}" aria-pressed="${
           i === selected
         }" aria-label="${h.address}, ${money(h.sold)}">${compact(
           h.sold
         )}</button>`
     )
     .join("")}
   <a href="#cover" class="pin house" style="${position(
     report.home
   )}" aria-label="${report.address}">${house}</a></div>
   <span class="credit">Esri · Map locations approximate</span></div>
   <article aria-live="polite">${listing()}</article></div>`;
  }
  function listView() {
    return `<p class="scope">Selected sales · ${report.mapPeriod}</p>${homes
      .map(
        (h, i) =>
          `<button class="listing" data-select="${i}"><img src="${photo(
            h
          )}" alt=""><span><b>${h.address}</b><strong>${money(h.sold)} · ${
            h.month
          }</strong><small>${h.area.toLocaleString("en-US")} sq ft · ${
            h.days
          } days</small></span>${arrow}</button>`
      )
      .join("")}`;
  }
  function comparison() {
    const [a, b] = pair.map((i) => homes[i]);
    const cards = pair
      .map((index, column) => {
        const h = homes[index];
        return `<div><button data-home="${index}" data-photo="1" aria-label="View ${
          h.address
        } photos"><img src="${photo(h)}" alt=""></button>
     <select aria-label="Choose home ${
       column + 1
     }" data-column="${column}">${homes
          .map(
            (other, i) =>
              `<option value="${i}" ${index === i ? "selected" : ""} ${
                i === pair[1 - column] ? "disabled" : ""
              }>${other.address}</option>`
          )
          .join("")}</select>
     <b>${money(h.sold)}</b><p>Sold · ${h.month} ${report.saleYear}</p></div>`;
      })
      .join("");
    const change = (h) =>
      (h.sold >= h.ask ? "+" : "−") + money(Math.abs(h.sold - h.ask));
    const insights =
      pair.includes(0) && pair.includes(1)
        ? note("comparison")
        : `<div class="pair-notes">${note(a.id, a.address)}${note(b.id, b.address)}</div>`;
    return `<div class="duo">${cards}</div><div class="table">
   ${row("Final ask", money(a.ask), money(b.ask))}
   ${row("Beds / baths", a.beds + " / " + a.baths, b.beds + " / " + b.baths)}
   ${row(
     "Above grade",
     a.area.toLocaleString("en-US") + " sq ft",
     b.area.toLocaleString("en-US") + " sq ft"
   )}
   ${row("Days on market", a.days, b.days)}
   ${row("Sale vs. ask", change(a), change(b))}</div>
   ${insights}<p class="src">${report.town} assessor · MLS PIN #${a.id} and #${
      b.id
    }</p>`;
  }
  function render(reset = true) {
    const view = page();
    if (view === "cover") main.innerHTML = overview();
    else {
      const content = { map: mapView, list: listView, compare: comparison }[
        view
      ]();
      main.innerHTML =
        `<section class="wrap">${header(view)}${content}</section>` +
        (view === "compare"
          ? footer("cover", "Overview")
          : footer("compare", "Compare homes"));
      if (view === "compare")
        track("comparisons", ...pair.map((i) => homes[i].id));
      if (view === "map") track("opens", homes[selected].id);
    }
    fillNotes();
    if (reset) window.scrollTo(0, 0);
  }
  main.addEventListener("click", (event) => {
    const el = event.target.closest("button,a");
    if (!el) return;
    if (el.matches(".contact")) track("text");
    if (el.dataset.page) location.hash = el.dataset.page;
    if (el.dataset.photo)
      openGallery(homes[Number(el.dataset.home)], Number(el.dataset.photo));
    if (el.dataset.select) {
      selected = Number(el.dataset.select);
      if (selected !== pair[0]) pair = [selected, pair[0]];
      if (page() === "list") location.hash = "map";
      else {
        main.querySelectorAll("[data-select]").forEach((pin) => {
          pin.classList.toggle("dark", pin === el);
          pin.setAttribute("aria-pressed", pin === el);
        });
        main.querySelector("article").innerHTML = listing();
        fillNotes();
        track("opens", homes[selected].id);
      }
    }
  });
  main.addEventListener("change", (e) => {
    if (!e.target.matches("select")) return;
    pair[Number(e.target.dataset.column)] = Number(e.target.value);
    selected = pair[0];
    render(false);
  });
  const dialog = document.querySelector("dialog");
  let galleryHome, number, swipeStart;
  function showPhoto(n) {
    number = ((n - 1 + galleryHome.photos) % galleryHome.photos) + 1;
    const slide = dialog.querySelector("img");
    slide.src = photo(galleryHome, number);
    slide.alt = galleryHome.address + " · photo " + number;
    dialog.querySelector("#caption").textContent = galleryHome.address;
    dialog.querySelector("#count").textContent =
      number + " / " + galleryHome.photos;
    track("photos", galleryHome.id);
  }
  function openGallery(home, n) {
    galleryHome = home;
    showPhoto(n);
    dialog.showModal();
  }
  dialog.querySelector("#close").onclick = () => dialog.close();
  dialog.querySelector("#previous").onclick = () => showPhoto(number - 1);
  dialog.querySelector("#next").onclick = () => showPhoto(number + 1);
  dialog.onkeydown = (e) => {
    if (e.key === "ArrowLeft") showPhoto(number - 1);
    if (e.key === "ArrowRight") showPhoto(number + 1);
  };
  // Leave zoom and vertical gestures to Safari.
  dialog.ontouchstart = (e) => {
    swipeStart = null;
    if (e.touches.length === 1 && e.target.id === "slide") {
      const { clientX, clientY } = e.touches[0];
      swipeStart = { clientX, clientY };
    }
  };
  dialog.ontouchcancel = () => {
    swipeStart = null;
  };
  dialog.ontouchend = (e) => {
    const start = swipeStart;
    swipeStart = null;
    if (!start || e.touches.length || window.visualViewport?.scale > 1) return;
    const dx = e.changedTouches[0].clientX - start.clientX;
    const dy = e.changedTouches[0].clientY - start.clientY;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy))
      showPhoto(number + (dx < 0 ? 1 : -1));
  };
  window.addEventListener("hashchange", () => {
    dialog.close();
    render();
  });
  render();
}
