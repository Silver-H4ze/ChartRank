import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { computeScore } from "@/lib/scoring";
import { clientIp, isRateLimited, hasBlockedWord } from "@/lib/moderation";

const supabase = () =>
  createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

/* GET /api/leaderboard?challenge_id=2026-07-13  -> top 20 + player count */
export async function GET(req) {
  const { searchParams } = new URL(req.url);
  const challenge_id = searchParams.get("challenge_id");
  if (!challenge_id || !/^\d{4}-\d{2}-\d{2}$/.test(challenge_id)) {
    return NextResponse.json({ error: "bad challenge_id" }, { status: 400 });
  }
  const sb = supabase();
  const [{ data: rows, error }, { count }] = await Promise.all([
    sb.from("scores").select("nickname,score,return_pct,bh_pct,drawdown_pct,trades")
      .eq("challenge_id", challenge_id).order("score", { ascending: false }).limit(20),
    sb.from("scores").select("id", { count: "exact", head: true }).eq("challenge_id", challenge_id),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ rows: rows ?? [], players: count ?? 0 });
}

/* POST /api/leaderboard  { challenge_id, nickname, return_pct, bh_pct, drawdown_pct, trades } */
export async function POST(req) {
  const ip = clientIp(req);
  if (isRateLimited(`leaderboard:${ip}`, 5))
    return NextResponse.json({ error: "too many posts — try again in a bit" }, { status: 429 });

  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }

  const { challenge_id, nickname, return_pct, bh_pct, drawdown_pct, trades } = body ?? {};
  if (!challenge_id || !/^\d{4}-\d{2}-\d{2}$/.test(challenge_id))
    return NextResponse.json({ error: "bad challenge_id" }, { status: 400 });
  const nick = String(nickname ?? "").trim().slice(0, 20);
  if (nick.length < 2 || !/^[\p{L}\p{N} _\-.]+$/u.test(nick))
    return NextResponse.json({ error: "nickname must be 2–20 letters/numbers" }, { status: 400 });
  if (hasBlockedWord(nick))
    return NextResponse.json({ error: "nickname not allowed" }, { status: 400 });
  const nums = [return_pct, bh_pct, drawdown_pct, trades];
  if (nums.some((v) => typeof v !== "number" || !isFinite(v)))
    return NextResponse.json({ error: "bad numbers" }, { status: 400 });
  if (return_pct < -100 || return_pct > 500 || bh_pct < -100 || bh_pct > 500 ||
      drawdown_pct < 0 || drawdown_pct > 100 || trades < 0 || trades > 500)
    return NextResponse.json({ error: "values out of range" }, { status: 400 });

  // Server recomputes the score — clients never send it. (Honor-system MVP:
  // the inputs themselves aren't verifiable without server-side replay; Phase 3 fixes that.)
  const { score } = computeScore({ retPct: return_pct, bhPct: bh_pct, maxDDPct: drawdown_pct, trades });

  const sb = supabase();
  const { error } = await sb.from("scores").insert({
    challenge_id, nickname: nick, score,
    return_pct: +return_pct.toFixed(2), bh_pct: +bh_pct.toFixed(2),
    drawdown_pct: +drawdown_pct.toFixed(2), trades: Math.round(trades),
  });
  if (error) {
    if (error.code === "23505")
      return NextResponse.json({ error: "that nickname already posted today — pick another" }, { status: 409 });
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
  return NextResponse.json({ ok: true, score });
}
