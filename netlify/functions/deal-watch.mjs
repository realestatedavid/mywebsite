import { getStore } from "@netlify/blobs";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { fields, whole } from "../../public/deal/model.js";
import { readVersioned } from "../lib/versioned.mjs";

const deals = {
  "andrew-randolph": {
    share: "4f173213cc",
    digest: "f9aa0175055748b632f7e7e089483bd32399c23daeaff394321552656599122e",
  },
};
const names = Object.keys(fields);
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reply = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const invalid = () => reply({ error: "Invalid request" }, 400);
const count = (n) => (Number.isInteger(n) && n >= 0 && n <= 86400 ? n : 0);
const valid = (name, n) =>
  n === null ||
  (Number.isFinite(n) &&
    n >= fields[name][2] &&
    n <= fields[name][3] &&
    (!whole.includes(name) || Number.isInteger(n)));

async function record(store, body, config, ip) {
  if (
    typeof body.id !== "string" ||
    typeof body.browser !== "string" ||
    !uuid.test(body.id) ||
    !uuid.test(body.browser) ||
    !Number.isSafeInteger(body.sequence) ||
    body.sequence < 1
  )
    return invalid();
  const inputs = {};
  for (const name of names) {
    const n = body.inputs?.[name];
    if (n !== undefined && valid(name, n)) inputs[name] = n;
  }
  const changes = (Array.isArray(body.changes) ? body.changes : [])
    .slice(-300)
    .filter((c) => Array.isArray(c) && names[c[0]] && valid(names[c[0]], c[1]))
    .map((c) => ({ name: names[c[0]], value: c[1], at: count(c[2]) }));
  const key = "visits/" + body.id;
  // A late beacon must never replace a newer snapshot of the same visit.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readVersioned(store, key);
    if (current && current.data.sequence >= body.sequence)
      return reply({ ok: true });
    const now = Date.now();
    const visit = {
      browser: body.browser,
      andrewLink: current?.data.andrewLink ?? body.share === config.share,
      ip: current?.data.ip ?? (typeof ip === "string" && isIP(ip) ? ip : null),
      sequence: body.sequence,
      started: current?.data.started ?? now,
      updated: now,
      seconds: count(body.seconds),
      texts: count(body.texts),
      inputs,
      changes,
    };
    const result = await store.setJSON(
      key,
      visit,
      current ? { onlyIfMatch: current.etag } : { onlyIfNew: true }
    );
    if (result.modified) return reply({ ok: true });
  }
  return reply({ error: "Retry" }, 409);
}

export default async function handler(req, context) {
  const url = new URL(req.url);
  const slug = url.searchParams.get("deal");
  if (!Object.hasOwn(deals, slug)) return invalid();
  const config = deals[slug];
  const action = url.searchParams.get("action");
  const authenticated =
    createHash("sha256")
      .update(req.headers.get("x-report-key") || "")
      .digest("hex") === config.digest;
  if (action !== "visit" && !authenticated)
    return reply({ error: "Private link required" }, 401);
  const validation =
    authenticated && req.headers.get("x-report-mode") === "validation";
  const store = getStore({
    name: (validation ? "verify-deal-" : "deal-") + slug,
    consistency: "strong",
  });
  if (action === "dashboard" && req.method === "GET") {
    const { blobs } = await store.list({ prefix: "visits/" });
    const visits = [];
    for (let i = 0; i < blobs.length; i += 12)
      visits.push(
        ...(await Promise.all(
          blobs.slice(i, i + 12).map((b) => store.get(b.key, { type: "json" }))
        ))
      );
    return reply({
      share: config.share,
      visits: visits.filter(Boolean).sort((a, b) => b.updated - a.updated),
    });
  }
  if (action !== "visit" || req.method !== "POST") return invalid();
  if (req.headers.get("origin") && req.headers.get("origin") !== url.origin)
    return invalid();
  if (
    /bot|spider|crawler|preview|facebookexternalhit|slackbot|whatsapp/i.test(
      req.headers.get("user-agent")
    )
  )
    return reply({ ignored: true });
  const raw = await req.text();
  if (raw.length > 20000) return invalid();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (!body || typeof body !== "object") return invalid();
  return record(store, body, config, context?.ip);
}
