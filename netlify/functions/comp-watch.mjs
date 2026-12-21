import { getStore } from "@netlify/blobs";
import { isIP } from "node:net";
import { createHash } from "node:crypto";
import { report, initialNotes } from "../../public/comp/109-cross/report.js";

import { validMarket } from "../../public/comp/analysis.js";
import { updateMeeting } from "../lib/meeting.mjs";
const reports = {
  [report.slug]: {
    sellerShare: "c8a17d6e92",
    digest: "cffd3ec58c3978a68b5fef14b67d3f83b2ece619acd6db2747c0f0a7c652be3e",
    marketDigest:
      "74ccd900414313a7daf24f1f168cf46de59c4a8c92137d52596347bf257a595c",
    fields: Object.keys(initialNotes),
    listings: report.homes.map((h) => h.id),
  },
};
const uuid = /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const reply = (body, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
const invalid = () => reply({ error: "Invalid request" }, 400);

// Some storage adapters expose the revision only in the listing.
async function readVersioned(store, key) {
  const doc = await store.getWithMetadata(key, { type: "json" });
  if (!doc || doc.etag) return doc;
  const { blobs } = await store.list();
  const revision = blobs.find((b) => b.key === key)?.etag;
  if (!revision) throw Error("Revision unavailable");
  const data = await store.get(key, { type: "json" });
  return { data, etag: revision };
}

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
  const count = (value) =>
    Number.isInteger(value) && value >= 0 && value <= 86400 ? value : 0;
  const views = {};
  for (const id of config.listings) {
    const item = body.views?.[id];
    if (item)
      views[id] = {
        opens: count(item.opens),
        photos: count(item.photos),
        comparisons: count(item.comparisons),
      };
  }
  const key = "visits/" + body.id;
  // A late beacon must never replace a newer snapshot of the same visit.
  for (let attempt = 0; attempt < 3; attempt++) {
    const current = await readVersioned(store, key);
    if (current && current.data.sequence >= body.sequence)
      return reply({ ok: true });
    const now = Date.now();
    const visit = {
      browser: body.browser,
      sellerLink: current?.data.sellerLink ?? body.share === config.sellerShare,
      ip: current?.data.ip ?? (typeof ip === "string" && isIP(ip) ? ip : null),
      sequence: body.sequence,
      started: current?.data.started ?? now,
      updated: now,
      seconds: count(body.seconds),
      texts: count(body.texts),
      views,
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
  const slug = url.searchParams.get("report");
  if (!Object.hasOwn(reports, slug)) return invalid();
  const config = reports[slug];
  const action = url.searchParams.get("action");
  const authenticated =
    createHash("sha256")
      .update(req.headers.get("x-report-key") || "")
      .digest("hex") === config.digest;
  const publicRead =
    req.method === "GET" && ["notes", "market"].includes(action);
  const marketWrite =
    req.method === "POST" &&
    action === "market" &&
    createHash("sha256")
      .update(req.headers.get("x-market-key") || "")
      .digest("hex") === config.marketDigest;
  if (!publicRead && action !== "visit" && !marketWrite && !authenticated)
    return reply({ error: "Private link required" }, 401);
  const validation =
    authenticated && req.headers.get("x-report-mode") === "validation";
  const store = getStore({
    name: (validation ? "verify-comp-" : "comp-") + slug,
    consistency: "strong",
  });
  if (req.method === "GET" && action === "notes") {
    const doc = await readVersioned(store, "notes");
    const meeting = await store.get("meeting", { type: "json" });
    return reply({
      notes: doc?.data ?? {},
      version: doc?.etag ?? null,
      meeting: meeting?.published ?? null,
    });
  }
  if (req.method === "GET" && action === "market") {
    return reply(await store.get("market", { type: "json" }));
  }
  if (req.method === "GET" && action === "meeting") {
    const doc = await readVersioned(store, "meeting");
    return reply({
      draft: doc?.data.draft ?? null,
      published: doc?.data.published ?? null,
      version: doc?.etag ?? null,
    });
  }
  if (action === "dashboard" && req.method === "GET") {
    const listing = await store.list();
    const blobs = listing.blobs.filter((blob) =>
      blob.key.startsWith("visits/")
    );
    const visits = [];
    for (let i = 0; i < blobs.length; i += 12) {
      visits.push(
        ...(await Promise.all(
          blobs.slice(i, i + 12).map((b) => store.get(b.key, { type: "json" }))
        ))
      );
    }
    return reply({
      sellerShare: config.sellerShare,
      visits: visits.filter(Boolean).sort((a, b) => b.updated - a.updated),
    });
  }
  if (req.method !== "POST") return invalid();
  if (req.headers.get("origin") && req.headers.get("origin") !== url.origin)
    return invalid();
  const raw = await req.text();
  if (raw.length > (marketWrite ? 100000 : 12000)) return invalid();
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return invalid();
  }
  if (!body || typeof body !== "object") return invalid();
  if (marketWrite) {
    if (
      !validMarket(body) ||
      body.asOf !==
        new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" })
    )
      return invalid();
    await store.setJSON("market", { asOf: body.asOf, rows: body.rows });
    return reply({ ok: true });
  }
  if (action === "meeting") {
    const current = await readVersioned(store, "meeting");
    if ((current?.etag ?? null) !== body.version)
      return reply({ error: "Reload before editing" }, 409);
    const next = updateMeeting(body, current?.data);
    if (!next) return invalid();
    const result = await store.setJSON(
      "meeting",
      next,
      current ? { onlyIfMatch: current.etag } : { onlyIfNew: true }
    );
    if (!result.modified) return reply({ error: "Reload before editing" }, 409);
    return reply({
      version: result.etag || (await readVersioned(store, "meeting")).etag,
      published: next.published,
    });
  }
  if (action === "visit") {
    if (
      /bot|spider|crawler|preview|facebookexternalhit|slackbot|whatsapp/i.test(
        req.headers.get("user-agent")
      )
    )
      return reply({ ignored: true });
    return record(store, body, config, context?.ip);
  }
  if (action === "notes") {
    const notes = {};
    for (const field of config.fields) {
      const value = body.notes?.[field];
      if (typeof value !== "string" || !value.trim() || value.length > 900)
        return invalid();
      notes[field] = value.trim();
    }
    const options = body.version
      ? { onlyIfMatch: body.version }
      : { onlyIfNew: true };
    const saved = await store.setJSON("notes", notes, options);
    return saved.modified
      ? reply({ version: saved.etag })
      : reply(
          { error: "Notes changed. Reload to review the latest version." },
          409
        );
  }
  return invalid();
}
