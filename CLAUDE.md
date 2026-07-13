# CLAUDE.md — instructions for Claude Code

You are working on ChartRank, a daily chart-reading challenge game. The core is complete (see README.md). Your job is the remaining 20%: verify, polish, and ship. Do NOT redesign the game, the scoring formula, or the visual theme (dark #0B0E14, amber #E8A33D, terminal-mono). Do NOT add features beyond this list — scope discipline is a project requirement.

## Task 1 — Verify it runs (do this first)
- `npm install && npm run dev`
- Fix any import/SSR issues. Note: `components/Game.jsx` uses localStorage and window — it is a client component ("use client" is set); keep it that way.
- Play a full training run and a full daily run. Confirm: chart renders, all 4 timeframes, zoom +/− and Fit, drag-scroll, trades execute, scorecard appears with grade, share card copies to clipboard.

## Task 2 — Mobile pass
- Test at 390px width. The trade button row, timeframe tabs, and playback controls must not overflow.
- The scorecard modal must be scrollable if content exceeds viewport height.
- Buttons need comfortable tap targets (≥40px height where possible without breaking the one-screen layout).

## Task 3 — Leaderboard hardening (small)
- Add simple in-memory rate limiting to POST /api/leaderboard (e.g. max 5 posts per IP per hour) — Vercel provides IP via headers.
- Add a profanity/slur blocklist check on nicknames (small list, case-insensitive).

## Task 4 — Countdown + streaks (client-only)
- On the already-played screen and the daily scorecard, show a live countdown to 00:00 UTC ("Next chart in 07:41:22").
- Streak tracking in localStorage: consecutive UTC days with a completed daily. Show "🔥 N day streak" in the daily header and append `🔥N` to the share card when streak ≥ 2. Keep it inside lib/share.js and components/Game.jsx.

## Task 5 — SEO/social basics
- Add Open Graph + Twitter card metadata in app/layout.jsx (title, description, and a static og image — generate a simple 1200×630 PNG matching the theme and put it in /public).
- Add favicon (simple amber candle glyph on dark).

## Task 6 — Deploy checklist
- Create GitHub repo, push.
- Vercel: import, set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SITE_URL.
- After the domain is chosen: update NEXT_PUBLIC_SITE_URL and EPOCH in lib/seed.js to the launch date.
- Smoke-test production: play daily, post a score, confirm it appears in Supabase and on the board.

## Explicitly OUT of scope for now (do not build)
Accounts/auth, ELO ratings, seasons, payments/Paddle, server-side replay verification, Arabic localization, drill packs. These are gated behind 500 weekly players (see PLAN.md).
