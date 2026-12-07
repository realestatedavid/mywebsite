-- 12 Carl Road Watch Checker tables (isolated, service-role only via carl-watch Edge Function)

create table if not exists public.carl_watch_contacts (
  code text primary key,
  kind text not null default 'agent' check (kind in ('agent', 'channel')),
  wave text not null default '',
  source text not null default '',
  agent_name text not null,
  first_name text not null default '',
  brokerage text not null default '',
  side text not null default '',
  example_sale text not null default '',
  email text not null default '',
  phone text not null default '',
  phone_classification text not null default '',
  text_draft text not null default '',
  email_sent_at timestamptz,
  text_sent_at timestamptz,
  status text not null default 'new' check (status in ('new', 'texted', 'replied', 'showing', 'done')),
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.carl_watch_events (
  id bigserial primary key,
  code text not null,
  visitor_id text not null,
  session_id text not null,
  event_type text not null check (event_type in ('page_view', 'photo_open', 'floor_plan', 'share_click', 'text_david', 'dwell', 'email_open')),
  detail text not null default '',
  shared_param boolean not null default false,
  device_kind text not null default '',
  referrer_host text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_carl_watch_events_code_created
  on public.carl_watch_events (code, created_at desc);

create index if not exists idx_carl_watch_events_created
  on public.carl_watch_events (created_at desc);

alter table public.carl_watch_contacts enable row level security;
alter table public.carl_watch_events enable row level security;

-- Lock down all direct client access; all reads/writes go through carl-watch Edge Function (service role).
revoke all on table public.carl_watch_contacts from anon, authenticated;
revoke all on table public.carl_watch_events from anon, authenticated;
