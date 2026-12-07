-- Track salted SHA-256 IP hashes on carl_watch_events so multi-IP forwards are detected cleanly.
alter table public.carl_watch_events
  add column if not exists ip_hash text not null default '';

create index if not exists idx_carl_watch_events_code_ip
  on public.carl_watch_events (code, ip_hash)
  where ip_hash <> '';
