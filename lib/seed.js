/* Daily challenge identity. Everyone on Earth gets the same seed per UTC day. */

export const EPOCH = "2026-07-13"; // launch day = Challenge #1
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://chartrank.app";

export function todayUTC() {
  return new Date().toISOString().slice(0, 10);
}

/* Deterministic seed from the date string. */
export function dailySeed(dateStr = todayUTC()) {
  let a = 7;
  for (const c of dateStr) a = (a * 31 + c.charCodeAt(0)) % 99991;
  return a + 1; // never 0
}

export function challengeId(dateStr = todayUTC()) {
  return dateStr; // "2026-07-13"
}

export function challengeNum(dateStr = todayUTC()) {
  const ms = Date.parse(dateStr) - Date.parse(EPOCH);
  return Math.max(1, Math.floor(ms / 86400000) + 1);
}

export const DAILY_PLAYABLE_DAYS = 120; // ~6 months per daily game: quick but meaningful
