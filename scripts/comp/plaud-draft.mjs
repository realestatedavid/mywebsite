// Accept only a reviewed, seller-appropriate summary on stdin. Never publish.
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { endpoint } from "../../public/comp/visits.js";
import { report } from "../../public/comp/109-cross/report.js";
const recap = readFileSync(0, "utf8").trim();
if (!recap || recap.length > 3500)
  throw Error("Supply the edited meeting recap");
const headers = {
  "x-report-key": readFileSync(
    homedir() + "/.gojo-private/" + report.slug + "-watch.txt",
    "utf8"
  ).trim(),
};
const url = "https://www.bostondavid.com" + endpoint(report.slug, "meeting");
async function request(body) {
  const r = await fetch(url, {
    headers,
    redirect: "error",
    method: body ? "POST" : "GET",
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Error("Unable to access draft: " + r.status);
  return r.json();
}
const { draft, version, published } = await request();
if (draft?.recap || published)
  throw Error("Existing summary preserved. Show suggested revision in chat.");
await request({
  intent: "draft",
  recap,
  price: draft?.price || "",
  choices: draft?.choices || {},
  version,
});
const result = await request();
if (result.draft.recap !== recap || result.published)
  throw Error("Check the private draft before retrying");
console.log("Private draft verified");
