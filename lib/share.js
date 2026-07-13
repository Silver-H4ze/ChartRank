import { SITE_URL } from "./seed";

/* Compress an equity curve into 8 emoji blocks (the "wordle grid" of ChartRank). */
export function sparkline(equityCurve) {
  if (!equityCurve || equityCurve.length < 2) return "▪▪▪▪▪▪▪▪";
  const n = 8;
  const step = (equityCurve.length - 1) / (n - 1);
  const pts = Array.from({ length: n }, (_, i) => equityCurve[Math.round(i * step)]);
  const start = pts[0];
  return pts
    .map((v) => {
      const r = (v - start) / start;
      if (r > 0.05) return "🟩";
      if (r > 0.005) return "🟢";
      if (r < -0.05) return "🟥";
      if (r < -0.005) return "🔴";
      return "⬜";
    })
    .join("");
}

export function shareText({ challengeNum, grade, score, retPct, bhPct, ddPct, trades, equityCurve, streak, seed }) {
  const sign = (v) => (v >= 0 ? "+" : "") + v.toFixed(1) + "%";
  const streakSuffix = streak >= 2 ? ` 🔥${streak}` : "";
  const heading = challengeNum != null
    ? `📈 ChartRank #${challengeNum} — Grade ${grade} (${score})${streakSuffix}`
    : `📈 ChartRank Training — Grade ${grade} (${score})`;
  const cta = challengeNum != null ? "Can you beat today's chart?" : "Can you beat this chart?";
  const link = challengeNum != null ? SITE_URL : `${SITE_URL}/training?seed=${seed}`;
  return [
    heading,
    sparkline(equityCurve),
    `Me ${sign(retPct)} vs B&H ${sign(bhPct)} · DD ${ddPct.toFixed(1)}% · ${trades} trades`,
    `${cta} ${link}`,
  ].join("\n");
}
