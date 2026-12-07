import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const CARL_WATCH_KEY = Deno.env.get('CARL_WATCH_KEY') ?? '';

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const ALLOWED_EVENTS = new Set([
  'page_view',
  'photo_open',
  'floor_plan',
  'share_click',
  'text_david',
  'dwell',
  'email_open',
]);

const PIXEL_GIF = new Uint8Array([
  71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 0, 0, 0, 255, 255, 255, 33, 249, 4, 1, 0, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59,
]);

const MAIL_PROXY_RE = /GoogleImageProxy|AppleWebKit.*Mail|YahooMailProxy|Outlook/i;

const ALLOWED_STATUSES = new Set(['new', 'texted', 'replied', 'showing', 'done']);

const BOT_RE =
  /bot|crawl|spider|slurp|facebookexternalhit|facebot|whatsapp|telegrambot|twitterbot|linkedinbot|slackbot|discordbot|applebot|preview|curl|wget|headless/i;

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-watch-key',
};

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function timingSafeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function checkAdminKey(req: Request, url: URL): boolean {
  if (!CARL_WATCH_KEY) return false;
  const provided = req.headers.get('x-watch-key') ?? url.searchParams.get('k') ?? '';
  return timingSafeEqual(provided, CARL_WATCH_KEY);
}

function cleanStr(v: unknown, max = 120): string {
  return String(v ?? '').trim().slice(0, max);
}

function cleanCode(v: unknown): string {
  const s = String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 32);
  return s || 'direct';
}

function extractClientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip');
  if (cf && cf.trim()) return cf.trim();
  const xff = req.headers.get('x-forwarded-for');
  if (xff && xff.trim()) return xff.split(',')[0].trim();
  const real = req.headers.get('x-real-ip');
  if (real && real.trim()) return real.trim();
  return '';
}

async function hashIp(ip: string): Promise<string> {
  if (!ip) return '';
  const data = new TextEncoder().encode(`${CARL_WATCH_KEY || 'carl12'}:${ip}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

async function handleTrack(req: Request): Promise<Response> {
  const ua = req.headers.get('user-agent') ?? '';
  if (BOT_RE.test(ua)) {
    return json({ ok: true, ignored: 'bot' });
  }

  let body: Record<string, unknown>;
  try {
    const text = await req.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }

  const eventType = cleanStr(body.event_type, 24);
  if (!ALLOWED_EVENTS.has(eventType)) {
    return json({ ok: false, error: 'invalid_event_type' }, 400);
  }

  const code = cleanCode(body.code);
  const visitorId = cleanStr(body.visitor_id, 64);
  const sessionId = cleanStr(body.session_id, 64);
  if (!visitorId || !sessionId) {
    return json({ ok: false, error: 'missing_ids' }, 400);
  }

  let detail = cleanStr(body.detail, 80);
  if (eventType === 'dwell') {
    const secs = Math.max(0, Math.min(3600, Math.round(Number(detail) || 0)));
    detail = String(secs);
  }

  const deviceKind = cleanStr(body.device_kind, 20);
  const referrerHost = cleanStr(body.referrer_host, 120);
  const sharedParam = Boolean(body.shared_param);
  const ipHash = await hashIp(extractClientIp(req));

  const { error } = await supabase.from('carl_watch_events').insert({
    code,
    visitor_id: visitorId,
    session_id: sessionId,
    event_type: eventType,
    detail,
    shared_param: sharedParam,
    device_kind: deviceKind,
    referrer_host: referrerHost,
    ip_hash: ipHash,
  });

  if (error) {
    console.error('carl_watch_events insert error:', error);
    return json({ ok: false, error: 'db_error' }, 500);
  }

  return json({ ok: true });
}

async function handlePixel(req: Request, url: URL): Promise<Response> {
  const code = cleanCode(url.searchParams.get('p'));
  const ua = req.headers.get('user-agent') ?? '';
  if (code !== 'direct' && !BOT_RE.test(ua)) {
    const isProxy = MAIL_PROXY_RE.test(ua);
    const ipHash = await hashIp(extractClientIp(req));
    const { error } = await supabase.from('carl_watch_events').insert({
      code,
      visitor_id: isProxy ? 'mail-proxy' : 'mail-open',
      session_id: 'px_' + crypto.randomUUID().slice(0, 12),
      event_type: 'email_open',
      detail: isProxy ? 'proxy' : 'direct',
      shared_param: false,
      device_kind: 'email',
      referrer_host: '',
      ip_hash: ipHash,
    });
    if (error) console.error('pixel insert error:', error);
  }
  return new Response(PIXEL_GIF, {
    status: 200,
    headers: {
      'Content-Type': 'image/gif',
      'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
      'Pragma': 'no-cache',
    },
  });
}

async function handleDashboard(): Promise<Response> {
  const [{ data: contacts, error: cErr }, { data: events, error: eErr }] = await Promise.all([
    supabase.from('carl_watch_contacts').select('*').order('created_at', { ascending: true }),
    supabase.from('carl_watch_events').select('*').order('created_at', { ascending: true }).limit(20000),
  ]);

  if (cErr || eErr) {
    console.error('dashboard query error:', cErr ?? eErr);
    return json({ ok: false, error: 'db_error' }, 500);
  }

  type Agg = {
    sessions: Set<string>;
    devices: Set<string>;
    ips: Set<string>;
    shared_sessions: Set<string>;
    photos: Set<string>;
    floor_plans: Set<string>;
    share_clicks: number;
    text_taps: number;
    email_opens: number;
    session_dwell: Map<string, number>;
    last_active_at: string | null;
    first_active_at: string | null;
    device_kinds: Set<string>;
  };

  const byCode = new Map<string, Agg>();
  const ensure = (code: string): Agg => {
    let a = byCode.get(code);
    if (!a) {
      a = {
        sessions: new Set(),
        devices: new Set(),
        ips: new Set(),
        shared_sessions: new Set(),
        photos: new Set(),
        floor_plans: new Set(),
        share_clicks: 0,
        text_taps: 0,
        email_opens: 0,
        session_dwell: new Map(),
        last_active_at: null,
        first_active_at: null,
        device_kinds: new Set(),
      };
      byCode.set(code, a);
    }
    return a;
  };

  for (const ev of events ?? []) {
    const a = ensure(ev.code);
    if (ev.event_type === 'email_open') {
      a.email_opens += 1;
      if (!a.last_active_at || ev.created_at > a.last_active_at) a.last_active_at = ev.created_at;
      continue;
    }
    a.devices.add(ev.visitor_id);
    if (ev.ip_hash) a.ips.add(ev.ip_hash);
    if (ev.device_kind) a.device_kinds.add(ev.device_kind);
    if (!a.first_active_at || ev.created_at < a.first_active_at) a.first_active_at = ev.created_at;
    if (!a.last_active_at || ev.created_at > a.last_active_at) a.last_active_at = ev.created_at;

    if (ev.event_type === 'page_view') {
      a.sessions.add(ev.session_id);
      if (ev.shared_param) a.shared_sessions.add(ev.session_id);
    } else if (ev.event_type === 'photo_open') {
      a.sessions.add(ev.session_id);
      if (ev.detail) a.photos.add(ev.detail);
    } else if (ev.event_type === 'floor_plan') {
      a.sessions.add(ev.session_id);
      if (ev.detail) a.floor_plans.add(ev.detail);
    } else if (ev.event_type === 'share_click') {
      a.sessions.add(ev.session_id);
      a.share_clicks += 1;
    } else if (ev.event_type === 'text_david') {
      a.sessions.add(ev.session_id);
      a.text_taps += 1;
    } else if (ev.event_type === 'dwell') {
      const secs = Number(ev.detail) || 0;
      const prev = a.session_dwell.get(ev.session_id) ?? 0;
      if (secs > prev) a.session_dwell.set(ev.session_id, secs);
    }
  }

  const summarize = (a?: Agg) => {
    if (!a) {
      return {
        visits: 0,
        devices: 0,
        unique_ips: 0,
        shared_visits: 0,
        share_clicks: 0,
        forwarded: false,
        unique_photos: 0,
        floor_plans: [] as string[],
        text_taps: 0,
        email_opens: 0,
        dwell_sec: 0,
        first_active_at: null as string | null,
        last_active_at: null as string | null,
        heat_score: 0,
        is_hot: false,
      };
    }
    const visits = a.sessions.size;
    const devices = a.devices.size;
    const unique_ips = a.ips.size;
    const shared_visits = a.shared_sessions.size;
    const unique_photos = a.photos.size;
    const floor_plans = Array.from(a.floor_plans);
    let dwell_sec = 0;
    for (const s of a.session_dwell.values()) dwell_sec += s;

    const forwarded = devices >= 2 || unique_ips >= 2 || shared_visits > 0;
    const is_hot =
      forwarded ||
      a.text_taps > 0 ||
      a.share_clicks > 0 ||
      unique_photos >= 5 ||
      (floor_plans.length > 0 && visits >= 2);
    const heat_score =
      a.text_taps * 100 +
      (forwarded ? 60 : 0) +
      Math.max(0, devices - 1) * 25 +
      Math.max(0, unique_ips - 1) * 15 +
      a.share_clicks * 35 +
      unique_photos * 4 +
      floor_plans.length * 12 +
      visits * 10 +
      Math.min(Math.round(dwell_sec / 10), 25);

    return {
      visits,
      devices,
      unique_ips,
      shared_visits,
      share_clicks: a.share_clicks,
      forwarded,
      unique_photos,
      floor_plans,
      text_taps: a.text_taps,
      email_opens: a.email_opens,
      dwell_sec,
      first_active_at: a.first_active_at,
      last_active_at: a.last_active_at,
      heat_score,
      is_hot,
    };
  };

  const agents = [];
  const channels = [];
  const knownCodes = new Set<string>();

  for (const c of contacts ?? []) {
    knownCodes.add(c.code);
    const metrics = summarize(byCode.get(c.code));
    const item = { ...c, ...metrics };
    if (c.kind === 'channel') channels.push(item);
    else agents.push(item);
  }

  // Sort agents: heat_score desc, then last_active_at desc, then Wave 1 first
  agents.sort((a, b) => {
    if (b.heat_score !== a.heat_score) return b.heat_score - a.heat_score;
    const ta = a.last_active_at ?? '';
    const tb = b.last_active_at ?? '';
    if (tb !== ta) return tb.localeCompare(ta);
    const wa = a.wave.startsWith('Wave 1') ? 0 : 1;
    const wb = b.wave.startsWith('Wave 1') ? 0 : 1;
    if (wa !== wb) return wa - wb;
    return a.agent_name.localeCompare(b.agent_name);
  });

  // Untagged / direct traffic
  const directMetrics = summarize(byCode.get('direct'));
  const unknownCodes = Array.from(byCode.keys()).filter((k) => k !== 'direct' && !knownCodes.has(k));

  const kpis = {
    total_agents: agents.length,
    emailed_agents: agents.filter((a) => Boolean(a.email_sent_at)).length,
    texted_agents: agents.filter((a) => Boolean(a.text_sent_at) || a.status === 'texted').length,
    clicked_agents: agents.filter((a) => a.visits > 0).length,
    hot_agents: agents.filter((a) => a.is_hot).length,
    forwarded_agents: agents.filter((a) => a.forwarded).length,
    text_tap_agents: agents.filter((a) => a.text_taps > 0).length,
    total_share_clicks:
      agents.reduce((s, a) => s + a.share_clicks, 0) +
      channels.reduce((s, c) => s + c.share_clicks, 0) +
      directMetrics.share_clicks,
    channel_visits: channels.reduce((s, c) => s + c.visits, 0),
    direct_visits: directMetrics.visits,
  };

  return json({
    ok: true,
    generated_at: new Date().toISOString(),
    kpis,
    agents,
    channels,
    direct: directMetrics,
    unknown_code_count: unknownCodes.length,
  });
}

async function handlePatch(req: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }

  const code = cleanCode(body.code);
  if (!code || code === 'direct') {
    return json({ ok: false, error: 'missing_code' }, 400);
  }

  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.status === 'string') {
    if (!ALLOWED_STATUSES.has(body.status)) {
      return json({ ok: false, error: 'invalid_status' }, 400);
    }
    patch.status = body.status;
    if (body.status === 'texted') {
      patch.text_sent_at = new Date().toISOString();
    }
  }
  if (typeof body.notes === 'string') {
    patch.notes = body.notes.slice(0, 1000);
  }
  if (body.mark_emailed === true) {
    patch.email_sent_at = new Date().toISOString();
  }
  if (body.mark_texted === true) {
    patch.text_sent_at = new Date().toISOString();
    if (!patch.status) patch.status = 'texted';
  }

  const { data, error } = await supabase
    .from('carl_watch_contacts')
    .update(patch)
    .eq('code', code)
    .select('code, status, notes, email_sent_at, text_sent_at, updated_at')
    .single();

  if (error) {
    console.error('carl_watch_contacts patch error:', error);
    return json({ ok: false, error: 'db_error' }, 500);
  }

  return json({ ok: true, contact: data });
}

async function handleSeed(req: Request): Promise<Response> {
  let body: { contacts?: Record<string, unknown>[] };
  try {
    body = await req.json();
  } catch {
    return json({ ok: false, error: 'invalid_json' }, 400);
  }
  const rows = Array.isArray(body.contacts) ? body.contacts : [];
  if (!rows.length) return json({ ok: false, error: 'empty_contacts' }, 400);

  const { error } = await supabase
    .from('carl_watch_contacts')
    .upsert(rows, { onConflict: 'code' });

  if (error) {
    console.error('seed upsert error:', error);
    return json({ ok: false, error: error.message }, 500);
  }
  return json({ ok: true, upserted: rows.length });
}

async function handleClearTest(): Promise<Response> {
  const { error, count } = await supabase
    .from('carl_watch_events')
    .delete({ count: 'exact' })
    .like('visitor_id', 'test-%');

  if (error) {
    return json({ ok: false, error: error.message }, 500);
  }
  return json({ ok: true, deleted: count ?? 0 });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }

  const url = new URL(req.url);
  const action = url.searchParams.get('action') ?? '';

  if (req.method === 'POST' && !action) {
    return await handleTrack(req);
  }
  if (req.method === 'GET' && url.searchParams.has('p')) {
    return await handlePixel(req, url);
  }

  if (!checkAdminKey(req, url)) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  if (req.method === 'GET') {
    return await handleDashboard();
  }
  if (req.method === 'PATCH') {
    return await handlePatch(req);
  }
  if (req.method === 'POST' && action === 'seed') {
    return await handleSeed(req);
  }
  if (req.method === 'POST' && action === 'clear-test') {
    return await handleClearTest();
  }

  return json({ ok: false, error: 'method_not_allowed' }, 405);
});
