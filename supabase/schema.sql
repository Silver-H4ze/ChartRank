-- ChartRank leaderboard schema
-- Run this in Supabase SQL Editor once.

create table if not exists scores (
  id bigint generated always as identity primary key,
  challenge_id text not null,                -- "2026-07-13"
  nickname text not null check (char_length(nickname) between 2 and 20),
  score int not null check (score between 0 and 3000),
  return_pct numeric(8,2) not null check (return_pct between -100 and 500),
  bh_pct numeric(8,2) not null check (bh_pct between -100 and 500),
  drawdown_pct numeric(8,2) not null check (drawdown_pct between 0 and 100),
  trades int not null check (trades between 0 and 500),
  created_at timestamptz not null default now(),
  unique (challenge_id, nickname)            -- one entry per nickname per day
);

create index if not exists scores_board_idx on scores (challenge_id, score desc);

-- Lock the table from the public anon key entirely.
-- The Next.js API route uses the service-role key (bypasses RLS) so no policies needed.
alter table scores enable row level security;
