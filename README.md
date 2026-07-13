# ChartRank

Daily chart-reading challenge. Same seeded market for every player, one attempt, graded on decision quality (edge over buy & hold, drawdown control, trade discipline) — not raw P&L.

## What's already built

- `lib/engine.js` — deterministic market generator (seeded hourly candles), timeframe resampling (1H/4H/D/W), SMA/RSI
- `lib/seed.js` — daily challenge identity: date → seed, challenge number
- `lib/scoring.js` — composite score + S/A/B/C/D grade + educational feedback notes
- `lib/share.js` — Wordle-style share card with emoji equity sparkline
- `components/Game.jsx` — the full game: candlestick chart, zoom/fit, drag-scroll, playback speeds, trading, trade log, pattern cheat sheet, end-of-run scorecard with share + leaderboard submit; `mode="daily"` (rated, one attempt, localStorage lock) or `mode="training"`
- `app/` — landing page, /daily, /training, /api/leaderboard (GET board, POST score with validation)
- `supabase/schema.sql` — leaderboard table with constraints + RLS lock

## Setup (≈30 minutes)

1. **Install & run locally**
   ```bash
   npm install
   npm run dev
   ```
   Training mode and daily mode work immediately with NO backend — the leaderboard just shows as unavailable until Supabase is connected.

2. **Supabase** (free tier)
   - Create project at supabase.com
   - SQL Editor → paste `supabase/schema.sql` → run
   - Project Settings → API → copy the URL and the `service_role` key

3. **Environment**
   ```bash
   cp .env.example .env.local
   # fill SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SITE_URL
   ```

4. **Deploy**
   - Push to GitHub, import in Vercel, add the same 3 env vars, deploy.
   - Point your domain at Vercel. Update `NEXT_PUBLIC_SITE_URL` and `EPOCH` in `lib/seed.js` to your real launch date (that date becomes Challenge #1).

## Key design decisions (don't accidentally undo these)

- **Synthetic seeded data is a feature**: no market-data licensing costs, charts can't be memorized or looked up (anti-cheat), infinite content.
- **Daily = short game**: 120 trading days (~3–5 min at 12×). Training = ~5 years.
- **Score is recomputed server-side** from submitted stats; clients never send a score. (Inputs are honor-system in MVP — full server-side replay verification is a Phase 3 item, see PLAN.md.)
- **One attempt** enforced via localStorage (soft lock — fine for MVP, accounts harden it later).
- Scorecard buttons lock for 3s so end-of-game taps can't skip the result.

## Legal line

Always present as a training game. Never claim or imply real-market returns.
