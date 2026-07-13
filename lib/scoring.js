/* ChartRank scoring — the educational core.
   Rewards beating buy & hold with controlled drawdown and disciplined trade count.
   A +8% return with 15% drawdown and 40 trades should score BELOW +6% with 4% DD and 5 trades. */

export function computeScore({ retPct, bhPct, maxDDPct, trades }) {
  const delta = retPct - bhPct;              // skill = edge over doing nothing
  const ddPenalty = maxDDPct * 15;           // risk management is graded
  const churnPenalty = Math.max(0, trades - 12) * 10; // overtrading is graded
  let score = Math.round(1000 + delta * 30 - ddPenalty - churnPenalty);
  score = Math.max(0, Math.min(3000, score));

  const grade =
    score >= 1250 ? "S" :
    score >= 1120 ? "A" :
    score >= 1010 ? "B" :
    score >= 900 ? "C" : "D";

  return { score, grade, delta: +delta.toFixed(2) };
}

/* One-line explanations shown on the score screen — this is where players learn. */
export function scoreNotes({ retPct, bhPct, maxDDPct, trades }) {
  const notes = [];
  const delta = retPct - bhPct;
  if (delta > 0) notes.push(`You beat buy & hold by ${delta.toFixed(1)}pp — your timing added real value.`);
  else notes.push(`Buy & hold beat you by ${(-delta).toFixed(1)}pp — were your entries at support/breakouts, or chasing?`);
  if (maxDDPct > 12) notes.push(`Max drawdown ${maxDDPct.toFixed(1)}% is heavy — cut losers sooner or size smaller.`);
  else if (maxDDPct < 5) notes.push(`Drawdown kept under ${Math.ceil(maxDDPct)}% — excellent risk control.`);
  if (trades > 12) notes.push(`${trades} trades is churning — fees and noise eat this alive in real markets.`);
  else if (trades > 0 && trades <= 6) notes.push(`${trades} selective trades — patience is a position.`);
  if (trades === 0) notes.push(`Zero trades scores as pure buy-&-hold-neutral. Sitting out IS a valid call on a bad chart.`);
  return notes;
}
