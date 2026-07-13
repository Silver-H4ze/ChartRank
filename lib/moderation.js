/* Simple in-memory rate limit: max N hits per key per window.
   Best-effort — resets on cold start / doesn't share state across serverless instances,
   but stops casual spam without needing infra. Keyed (not just by IP) so different
   endpoints keep separate quotas. */
const RATE_WINDOW_MS = 60 * 60 * 1000;
const hits = new Map(); // key -> timestamps[]

export function clientIp(req) {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

export function isRateLimited(key, limit = 5) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return true;
  }
  recent.push(now);
  hits.set(key, recent);
  return false;
}

/* Small, case-insensitive blocklist for nicknames. Not exhaustive — just stops the obvious stuff. */
const BLOCKLIST = [
  "fuck", "shit", "cunt", "bitch", "bastard", "asshole", "dickhead",
  "nigger", "nigga", "faggot", "fag", "retard", "spic", "chink", "gook", "kike", "tranny",
  "whore", "slut", "rape", "rapist", "nazi", "hitler",
];

export function hasBlockedWord(nickname) {
  const normalized = nickname.toLowerCase().replace(/[^a-z0-9]/g, "");
  return BLOCKLIST.some((w) => normalized.includes(w));
}
