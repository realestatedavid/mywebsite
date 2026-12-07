#!/usr/bin/env node
// Seed all 147 12 Carl Road outreach agents + 4 Facebook group channels into carl_watch_contacts.
// Usage:
//   CARL_WATCH_KEY=<secret> node scripts/seed-carl-watch.mjs [--file /path/to/12-carl-drafts-147.json] [--api <url>]

import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const argv = process.argv.slice(2);
const flag = (name, fallback = "") => {
  const i = argv.indexOf(name);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : fallback;
};

const apiBase = flag("--api", "https://gwxmmlxjmpyvtvrsywuj.supabase.co/functions/v1/carl-watch");
const filePath = flag(
  "--file",
  join(homedir(), "gojo-workspace/research/12-carl-road/12-carl-drafts-147.json"),
);
const key = process.env.CARL_WATCH_KEY || flag("--key", "");

if (!key) {
  console.error("Missing CARL_WATCH_KEY env var or --key flag.");
  process.exit(1);
}

const drafts = JSON.parse(readFileSync(filePath, "utf-8"));

const channels = [
  {
    code: "social",
    kind: "channel",
    wave: "Wave 3 - Social",
    source: "Social Story",
    agent_name: "Social Media / Story",
    first_name: "",
    brokerage: "Instagram / Facebook Story (branded Text David)",
    side: "Channel",
    example_sale: "",
    email: "",
    phone: "",
    phone_classification: "",
    text_draft: "",
    status: "new",
    notes: "Branded link with Text David for social media stories",
  },
  {
    code: "fb_aac",
    kind: "channel",
    wave: "Wave 3 - Facebook",
    source: "Facebook Group",
    agent_name: "All Agent Connect Massachusetts",
    first_name: "",
    brokerage: "Tier 1 Agent Group (~4,000)",
    side: "Channel",
    example_sale: "https://facebook.com/groups/1738456039736879/",
    email: "",
    phone: "",
    phone_classification: "",
    text_draft: "",
    status: "new",
    notes: "Tier 1 agent-only group",
  },
  {
    code: "fb_cs",
    kind: "channel",
    wave: "Wave 3 - Facebook",
    source: "Facebook Group",
    agent_name: "Coming Soon & Buyer Needs (MetroWest/MetroBoston)",
    first_name: "",
    brokerage: "Tier 1 Agent Group (~1,000)",
    side: "Channel",
    example_sale: "https://facebook.com/groups/986845398101513/",
    email: "",
    phone: "",
    phone_classification: "",
    text_draft: "",
    status: "new",
    notes: "Tier 1 agent-only coming-soon group",
  },
  {
    code: "fb_gb",
    kind: "channel",
    wave: "Wave 3 - Facebook",
    source: "Facebook Group",
    agent_name: "Greater Boston Off Market Properties",
    first_name: "",
    brokerage: "Tier 2 Off-Market Group (~25,000)",
    side: "Channel",
    example_sale: "https://facebook.com/groups/2128299660716831/",
    email: "",
    phone: "",
    phone_classification: "",
    text_draft: "",
    status: "new",
    notes: "Tier 2 largest Greater Boston reach",
  },
  {
    code: "fb_mome",
    kind: "channel",
    wave: "Wave 3 - Facebook",
    source: "Facebook Group",
    agent_name: "Massachusetts Off Market Real Estate",
    first_name: "",
    brokerage: "Tier 2 Off-Market Group (~5,000)",
    side: "Channel",
    example_sale: "https://facebook.com/groups/177984340823501/",
    email: "",
    phone: "",
    phone_classification: "",
    text_draft: "",
    status: "new",
    notes: "Tier 2 statewide off-market group",
  },
];

const agentRows = drafts.map((d) => ({
  code: d.tracking_code,
  kind: "agent",
  wave: d.wave || "",
  source: d.source || "",
  agent_name: d.agent,
  first_name: d.first_name || "",
  brokerage: d.brokerage || "",
  side: d.side || "",
  example_sale: d.example_sale || "",
  email: d.email || "",
  phone: d.confirmed_text_phone || d.other_phone || "",
  phone_classification: d.phone_classification || "",
  text_draft: d.text_body || "",
  status: "new",
  notes: "",
}));

const allRows = [...agentRows, ...channels];

const res = await fetch(`${apiBase}?action=seed`, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    "x-watch-key": key,
  },
  body: JSON.stringify({ contacts: allRows }),
});

const out = await res.json();
if (!res.ok || !out.ok) {
  console.error("Seed failed:", res.status, out);
  process.exit(1);
}

console.log(JSON.stringify({ ok: true, agents: agentRows.length, channels: channels.length, total: out.upserted }));
