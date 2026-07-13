"use client";
import { useEffect, useState } from "react";
import { challengeId, challengeNum } from "@/lib/seed";

const T = {
  bg: "#0B0E14", panel: "#12161F", border: "#222938", text: "#D6DAE3",
  dim: "#7A8294", faint: "#4A5164", amber: "#E8A33D", amberDim: "#8A6526",
  up: "#3DD68C", down: "#F0564A",
  mono: "ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
};

export default function Home() {
  const [players, setPlayers] = useState(null);
  const num = challengeNum();

  useEffect(() => {
    fetch(`/api/leaderboard?challenge_id=${challengeId()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setPlayers(j.players))
      .catch(() => {});
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: T.mono, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <div style={{ maxWidth: 440, width: "100%", textAlign: "center" }}>
        <div style={{ fontSize: 11, letterSpacing: 4, color: T.amberDim, marginBottom: 8 }}>📈 CHARTRANK</div>
        <h1 style={{ fontSize: 26, fontWeight: 800, margin: "0 0 10px", lineHeight: 1.3 }}>
          Can you actually<br />read charts?
        </h1>
        <p style={{ fontSize: 12.5, color: T.dim, lineHeight: 1.7, margin: "0 0 24px" }}>
          One chart a day. Same market for every player on Earth.
          One attempt, no rewind. Graded on skill — beating buy & hold
          with controlled drawdown — not on lucky gains.
        </p>

        <a href="/daily" style={{
          display: "block", background: T.amber, color: "#0B0E14", textDecoration: "none",
          fontWeight: 800, fontSize: 15, borderRadius: 10, padding: "14px 0", marginBottom: 10,
        }}>
          ▶ Play Daily #{num}{players != null ? ` · ${players} played` : ""}
        </a>

        <a href="/training" style={{
          display: "block", background: "transparent", color: T.amber, textDecoration: "none",
          border: `1px solid ${T.amberDim}`, fontWeight: 700, fontSize: 13, borderRadius: 10, padding: "12px 0",
        }}>
          Training mode — unlimited charts
        </a>

        <div style={{ marginTop: 28, textAlign: "left", background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 16 }}>
          <div style={{ fontSize: 10, letterSpacing: 2, color: T.amberDim, marginBottom: 8 }}>HOW SCORING WORKS</div>
          <div style={{ fontSize: 11.5, color: T.dim, lineHeight: 1.8 }}>
            <span style={{ color: T.up }}>+</span> Return above buy & hold (your timing edge)<br />
            <span style={{ color: T.down }}>−</span> Max drawdown (risk management is graded)<br />
            <span style={{ color: T.down }}>−</span> Overtrading beyond 12 trades (discipline is graded)<br />
            <span style={{ color: T.amber }}>S / A / B / C / D</span> — grade S means top-tier decision quality.
          </div>
        </div>

        <div style={{ fontSize: 10, color: T.faint, marginTop: 18, lineHeight: 1.6 }}>
          Simulated markets — a training game, not financial advice and not indicative of real-market results.
        </div>
      </div>
    </div>
  );
}
