import { items, matchHomes, money } from "./analysis.js";
export async function review(report, request) {
  const root = document.getElementById("meeting");
  const $ = (s) => root.querySelector(s);
  let data;
  try {
    data = await request("meeting");
  } catch {
    root.append("Unable to load your private draft. Reload to retry.");
    return;
  }
  const { draft } = data;
  root.insertAdjacentHTML(
    "beforeend",
    `
 <p>Only you can see the walkthrough and working range. Save a draft before changing devices.</p>
 <div class="input-grid">${Object.entries(items)
   .map(
     ([k, [label, ...values]]) =>
       `<label>${label}<select data-item="${k}"><option value="">Unverified</option>${values
         .map((v) => `<option>${v}</option>`)
         .join("")}</select></label>`
   )
   .join("")}</div>
 <section class="review"><h3>Closest comparisons</h3><div id="matches"></div><p id="range"></p><p>Based on documented features, street and above-grade area. Check condition, timing and repairs before selecting a price. No automatic dollar adjustments.</p></section>
 <h2>Meeting summary</h2>
 <p>Review the recap prepared from PLAUD or enter your own. Only include details for the seller. Keep the recommended price in its separate field.</p>
 <label>Notes from our meeting<textarea id="recap" maxlength="3500" placeholder="Priorities, improvements, preparation and next steps"></textarea></label>
 <label>Recommended list price ($)<input id="price" inputmode="numeric" autocomplete="off" placeholder="Leave blank until reviewed"></label>
 <div class="actions"><button class="btn" data-intent="draft">Save private draft</button></div>
 <label class="approve"><input type="checkbox" id="include">Include my price on the seller page</label>
 <section class="review"><h3>Seller preview</h3><p id="preview"></p><strong id="preview-price"></strong></section>
 <label class="approve"><input type="checkbox" id="approved">I approve this exact preview for the seller link.</label>
 <div class="actions"><button class="btn" data-intent="approve" disabled>Publish approved summary</button><button class="danger" data-intent="withdraw">Remove from seller page</button></div>
 <p class="meeting-status" role="status"></p>`
  );
  const status = $(".meeting-status"),
    price = $("#price"),
    recap = $("#recap"),
    approve = $("#approved"),
    include = $("#include");
  const controls = [...root.querySelectorAll("[data-item]")];
  for (const el of controls) el.value = draft?.choices[el.dataset.item] || "";
  price.value = draft?.price || "";
  recap.value = draft?.recap || "";
  include.checked =
    !!data.published?.price && data.published.price === price.value;
  const choices = () =>
    Object.fromEntries(
      controls.filter((x) => x.value).map((x) => [x.dataset.item, x.value])
    );
  const cleanPrice = () =>
    price.value.trim().replace(/^\$/, "").replaceAll(",", "");
  function update() {
    const selected = choices();
    const best = matchHomes(report, selected).slice(0, 2);
    $("#matches").innerHTML = best
      .map(
        ({ home, matches }) =>
          `<p><b>${home.address} · ${money(
            home.sold
          )}</b><br>${home.area.toLocaleString("en-US")} sq ft · ${
            matches.length
              ? matches.map((k) => items[k][0] + " · " + selected[k]).join(", ")
              : home.sameStreet
              ? "Same street"
              : "Similar size"
          }</p>`
      )
      .join("");
    const sales = best.map((x) => x.home.sold).sort((a, b) => a - b);
    const needs = Object.keys(selected)
      .filter((k) => selected[k] === "Needs work")
      .map((k) => items[k][0]);
    $("#range").textContent =
      "Preliminary comparison range · " +
      sales.map(money).join(" to ") +
      (needs.length
        ? "\nReview repair costs for " + needs.join(", ").toLowerCase() + "."
        : "");
    $("#preview").textContent =
      recap.value.trim() || "Enter your summary to preview it here.";
    const okPrice =
      !price.value.trim() ||
      (/^\$?(?:\d{1,9}|\d{1,3}(?:,\d{3}){1,2})$/.test(price.value.trim()) &&
        Number(cleanPrice()) > 0);
    $("#preview-price").textContent =
      include.checked && okPrice && cleanPrice()
        ? "Recommended list price · " + money(+cleanPrice())
        : "";
    $("[data-intent=approve]").disabled = !(
      approve.checked &&
      recap.value.trim() &&
      okPrice &&
      (!include.checked || cleanPrice())
    );
    $("[data-intent=withdraw]").hidden = !data.published;
    $("[data-intent=draft]").disabled = !okPrice;
    if (!okPrice || (include.checked && !cleanPrice()))
      status.textContent =
        "Enter a valid price in whole dollars or leave the price out.";
  }
  root.oninput = (e) => {
    if (e.target !== approve) approve.checked = false;
    status.textContent = "Unsaved changes";
    update();
  };
  const state = () =>
    data.published
      ? "A summary is published" +
        (data.published.price ? " with a price." : " without a price.")
      : "The seller sees the meeting placeholder.";
  status.textContent = state();
  update();
  root.onclick = async (e) => {
    const intent = e.target.dataset.intent;
    if (!intent) return;
    if (
      intent === "withdraw" &&
      !confirm(
        "Remove the summary and price from the seller link? Your private draft will remain."
      )
    )
      return;
    const payload = {
      version: data.version,
      intent,
      recap: recap.value,
      price: cleanPrice(),
      choices: choices(),
      approvePrice: include.checked,
      approveRecap: approve.checked,
    };
    const inputs = root.querySelectorAll("input,textarea,select,button");
    inputs.forEach((el) => (el.disabled = true));
    status.textContent = "Saving…";
    try {
      data = await request("meeting", payload);
      status.textContent =
        (intent === "draft" ? "Private draft saved. " : "") + state();
      approve.checked = false;
    } catch (err) {
      status.textContent = err.message;
    } finally {
      inputs.forEach((el) => (el.disabled = false));
      update();
    }
  };
}
