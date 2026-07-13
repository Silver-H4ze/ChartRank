-- ChartRank anonymous usage analytics
-- Run this in Supabase SQL Editor once (in addition to schema.sql).

create table if not exists events (
  id bigint generated always as identity primary key,
  client_id text not null,                          -- anonymous per-browser id (localStorage), no PII
  event text not null check (event in ('game_started', 'game_completed')),
  mode text not null check (mode in ('training', 'daily')),
  challenge_id text,                                 -- set only for daily events
  created_at timestamptz not null default now()
);

create index if not exists events_client_idx on events (client_id);
create index if not exists events_lookup_idx on events (event, mode, created_at);

-- Lock the table from the public anon key entirely, same as scores.
alter table events enable row level security;
