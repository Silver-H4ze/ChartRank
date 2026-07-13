import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { clientIp, isRateLimited } from "@/lib/moderation";

const supabase = () =>
  createClient(process.env.SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });

const VALID_EVENTS = new Set(["game_started", "game_completed"]);
const VALID_MODES = new Set(["training", "daily"]);

/* POST /api/track  { client_id, event, mode, challenge_id? }
   Anonymous usage counter — no accounts, no PII, just a random per-browser id. */
export async function POST(req) {
  const ip = clientIp(req);
  if (isRateLimited(`track:${ip}`, 120))
    return NextResponse.json({ error: "rate limited" }, { status: 429 });

  let body;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "bad json" }, { status: 400 }); }

  const { client_id, event, mode, challenge_id } = body ?? {};
  if (typeof client_id !== "string" || client_id.length < 8 || client_id.length > 100)
    return NextResponse.json({ error: "bad client_id" }, { status: 400 });
  if (!VALID_EVENTS.has(event)) return NextResponse.json({ error: "bad event" }, { status: 400 });
  if (!VALID_MODES.has(mode)) return NextResponse.json({ error: "bad mode" }, { status: 400 });

  const sb = supabase();
  const { error } = await sb.from("events").insert({
    client_id, event, mode,
    challenge_id: mode === "daily" && typeof challenge_id === "string" ? challenge_id : null,
  });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
