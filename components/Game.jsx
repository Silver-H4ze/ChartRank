"use client";
import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import {
  generateScenario, aggregate, sma, rsi, TIMEFRAMES, HOURS_PER_DAY, WARMUP_HOURS,
  fmt$, fmt$0, fmtDate, fmtDateTime, fmtAxis, fmtVol,
} from "@/lib/engine";
import { computeScore, scoreNotes } from "@/lib/scoring";
import { shareText } from "@/lib/share";
import { DAILY_PLAYABLE_DAYS } from "@/lib/seed";
import { track } from "@/lib/analytics";

/* ============ THEME ============ */
const T = {
  bg: "#0B0E14", panel: "#12161F", panelSoft: "#161B26", border: "#222938",
  text: "#D6DAE3", dim: "#7A8294", faint: "#4A5164",
  amber: "#E8A33D", amberDim: "#8A6526",
  up: "#3DD68C", down: "#F0564A", blue: "#5B9DD9", purple: "#A78BDA",
  mono: "ui-monospace, 'Cascadia Mono', 'JetBrains Mono', Menlo, Consolas, monospace",
};

const W = 920, PADR = 64, PLOTW = W - PADR;
const DEFAULT_WIN = 90;

const PATTERNS = [
  { name: "Support & Resistance", tip: "Price repeatedly bounces off a level. Buy near support in an uptrend; a clean break of resistance on high volume often continues. Levels from higher timeframes (W) matter more." },
  { name: "Trend + Pullback", tip: "In an uptrend (price above rising SMA20 > SMA50), wait for a dip toward SMA20/50 and buy the bounce. Reverse for downtrends." },
  { name: "Breakout", tip: "A tight range that resolves with a wide candle + volume spike. Enter on the break, stop below the range." },
  { name: "Double Bottom / Top", tip: "Two lows near the same price with a bounce between = 'W' bottom. Confirms when the middle high breaks. Mirror for tops." },
  { name: "Golden / Death Cross", tip: "SMA20 crossing above SMA50 = bullish momentum shift (golden). Crossing below = bearish (death)." },
  { name: "RSI Extremes", tip: "RSI < 30 = oversold, > 70 = overbought. Strongest as a timing filter with the trend, not against it." },
  { name: "Multi-Timeframe Confluence", tip: "Find the trend on W, the setup on D, the entry on 4H/1H. Daily support that lines up with the weekly SMA50 is far stronger than either alone." },
  { name: "Volume Confirmation", tip: "Real moves come with volume. A breakout on weak volume is more likely to fail (a 'fakeout')." },
];

/* ============ COUNTDOWN + STREAK (client-only, localStorage) ============ */
const STREAK_KEY = "chartrank-streak";

function msUntilUTCMidnight() {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime();
}

function fmtCountdown(ms) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = String(Math.floor(total / 3600)).padStart(2, "0");
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const s = String(total % 60).padStart(2, "0");
  return `${h}:${m}:${s}`;
}

function readStreak() {
  if (typeof window === "undefined") return { count: 0, lastDate: null };
  try { return JSON.parse(localStorage.getItem(STREAK_KEY)) || { count: 0, lastDate: null }; }
  catch { return { count: 0, lastDate: null }; }
}

/* consecutive UTC days = last completed daily was today or yesterday */
function daysBetween(a, b) {
  return Math.round((Date.parse(a) - Date.parse(b)) / 86400000);
}

function displayStreak(stored, today) {
  if (!stored.lastDate) return 0;
  const diff = daysBetween(today, stored.lastDate);
  return diff === 0 || diff === 1 ? stored.count : 0;
}

/* call once, on completing today's daily */
function bumpStreak(today) {
  const stored = readStreak();
  const diff = stored.lastDate ? daysBetween(today, stored.lastDate) : null;
  const count = diff === 0 ? stored.count : diff === 1 ? stored.count + 1 : 1;
  localStorage.setItem(STREAK_KEY, JSON.stringify({ count, lastDate: today }));
  return count;
}

/* ============ CHART (SVG) ============ */
function Chart({ candles, end, tfKey, win, futurePad, sma20, sma50, rsiSeries, trades, showSMA, showRSI }) {
  const H = 340, VOLH = 56, RSIH = showRSI ? 64 : 0, AXISH = 18;
  const atLive = end === candles.length - 1;
  const shown = Math.max(10, win - (atLive ? futurePad : 0));
  const start = Math.max(0, end - shown + 1);
  const visible = candles.slice(start, end + 1);
  if (!visible.length) return null;

  let lo = Infinity, hi = -Infinity, maxV = 0;
  visible.forEach((c, i) => {
    lo = Math.min(lo, c.low); hi = Math.max(hi, c.high);
    maxV = Math.max(maxV, c.volume);
    const g = start + i;
    if (showSMA && sma20[g]) { lo = Math.min(lo, sma20[g]); hi = Math.max(hi, sma20[g]); }
    if (showSMA && sma50[g]) { lo = Math.min(lo, sma50[g]); hi = Math.max(hi, sma50[g]); }
  });
  const pad = (hi - lo) * 0.06 || 1;
  lo -= pad; hi += pad;

  const cw = PLOTW / win;
  const x = (i) => (i - start) * cw + cw / 2;
  const y = (p) => ((hi - p) / (hi - lo)) * H;
  const vy = (v) => VOLH - (v / maxV) * (VOLH - 4);

  const last = candles[candles.length - 1];
  const lastY = y(last.close);
  const up = last.close >= last.open;

  const gridLines = [];
  const step = (hi - lo) / 5;
  for (let k = 1; k < 5; k++) {
    const p = lo + step * k;
    gridLines.push({ yy: y(p), label: p >= 100 ? p.toFixed(1) : p.toFixed(2) });
  }

  const axisStep = Math.max(12, Math.floor(shown / 4));
  const axisLabels = [];
  for (let g = start + 5; g <= end; g += axisStep) {
    axisLabels.push({ xx: x(g), label: fmtAxis(candles[g].date, tfKey) });
  }

  const smaPath = (arr) => {
    let dPath = "";
    for (let g = start; g <= end; g++) {
      if (arr[g] == null) continue;
      dPath += (dPath ? " L" : "M") + x(g).toFixed(1) + " " + y(arr[g]).toFixed(1);
    }
    return dPath;
  };

  let rsiPath = "";
  if (showRSI) {
    for (let g = start; g <= end; g++) {
      if (rsiSeries[g] == null) continue;
      const ry = ((100 - rsiSeries[g]) / 100) * (RSIH - 8) + 4;
      rsiPath += (rsiPath ? " L" : "M") + x(g).toFixed(1) + " " + ry.toFixed(1);
    }
  }

  const visTrades = trades.filter((t) => t.candleIdx >= start && t.candleIdx <= end && candles[t.candleIdx]);
  const totalH = H + AXISH + 4 + VOLH + (showRSI ? 8 + RSIH : 0);
  const nowX = x(end);

  return (
    <svg viewBox={`0 0 ${W} ${totalH}`} style={{ width: "100%", display: "block" }}>
      {gridLines.map((g, i) => (
        <g key={i}>
          <line x1={0} x2={PLOTW} y1={g.yy} y2={g.yy} stroke={T.border} strokeWidth="1" strokeDasharray="2 5" />
          <text x={PLOTW + 6} y={g.yy + 3} fill={T.faint} fontSize="10" fontFamily={T.mono}>{g.label}</text>
        </g>
      ))}

      {showSMA && <path d={smaPath(sma20)} fill="none" stroke={T.blue} strokeWidth="1.4" opacity="0.9" />}
      {showSMA && <path d={smaPath(sma50)} fill="none" stroke={T.purple} strokeWidth="1.4" opacity="0.9" />}

      {visible.map((c, i) => {
        const g = start + i;
        const cx = x(g);
        const col = c.close >= c.open ? T.up : T.down;
        const bw = Math.max(0.6, cw * 0.58);
        const topB = y(Math.max(c.open, c.close));
        const hB = Math.max(1, Math.abs(y(c.open) - y(c.close)));
        return (
          <g key={g} opacity={c.forming ? 0.75 : 1}>
            <line x1={cx} x2={cx} y1={y(c.high)} y2={y(c.low)} stroke={col} strokeWidth={cw < 2 ? 0.5 : 1} />
            <rect x={cx - bw / 2} y={topB} width={bw} height={hB} fill={col} rx="0.5" />
          </g>
        );
      })}

      <line x1={0} x2={PLOTW} y1={lastY} y2={lastY} stroke={up ? T.up : T.down} strokeWidth="1" strokeDasharray="4 3" opacity="0.7" />
      <rect x={PLOTW + 1} y={lastY - 8} width={PADR - 2} height={16} fill={up ? T.up : T.down} rx="2" />
      <text x={PLOTW + PADR / 2} y={lastY + 3.5} fill="#0B0E14" fontSize="10.5" fontWeight="700" fontFamily={T.mono} textAnchor="middle">
        {last.close.toFixed(2)}
      </text>

      {visTrades.map((t, i) => {
        const cx = x(t.candleIdx);
        const cy = t.side === "BUY" ? y(candles[t.candleIdx].low) + 14 : y(candles[t.candleIdx].high) - 14;
        return (
          <path key={"t" + i}
            d={t.side === "BUY"
              ? `M ${cx} ${cy - 6} L ${cx - 5} ${cy + 3} L ${cx + 5} ${cy + 3} Z`
              : `M ${cx} ${cy + 6} L ${cx - 5} ${cy - 3} L ${cx + 5} ${cy - 3} Z`}
            fill={t.side === "BUY" ? T.up : T.down}
            stroke="#0B0E14" strokeWidth="0.8"
          />
        );
      })}

      {atLive ? (
        <g>
          <line x1={nowX} x2={nowX} y1={0} y2={H} stroke={T.amber} strokeWidth="1" strokeDasharray="3 4" opacity="0.45" />
          <rect x={nowX - 17} y={2} width={34} height={15} rx="3" fill={T.amber} />
          <text x={nowX} y={13} fill="#0B0E14" fontSize="9.5" fontWeight="700" fontFamily={T.mono} textAnchor="middle">NOW</text>
        </g>
      ) : (
        <g>
          <rect x={PLOTW - 96} y={6} width={90} height={20} rx="4" fill={T.panelSoft} stroke={T.amberDim} />
          <text x={PLOTW - 51} y={20} fill={T.amber} fontSize="10.5" fontFamily={T.mono} textAnchor="middle">◀ SCROLLED</text>
        </g>
      )}

      <g transform={`translate(0 ${H})`}>
        <line x1={0} x2={PLOTW} y1={0.5} y2={0.5} stroke={T.border} strokeWidth="1" />
        {axisLabels.map((a, i) => (
          <text key={i} x={a.xx} y={13} fill={T.faint} fontSize="9.5" fontFamily={T.mono} textAnchor="middle">{a.label}</text>
        ))}
      </g>

      <g transform={`translate(0 ${H + AXISH + 4})`}>
        {visible.map((c, i) => {
          const g = start + i;
          const cx = x(g);
          const bw = Math.max(0.6, cw * 0.58);
          return (
            <rect key={g} x={cx - bw / 2} y={vy(c.volume)} width={bw} height={VOLH - vy(c.volume)}
              fill={c.close >= c.open ? T.up : T.down} opacity="0.45" />
          );
        })}
        <text x={4} y={11} fill={T.faint} fontSize="9.5" fontFamily={T.mono}>VOL {fmtVol(candles[end].volume)}</text>
      </g>

      {showRSI && (
        <g transform={`translate(0 ${H + AXISH + 4 + VOLH + 8})`}>
          <rect x={0} y={0} width={PLOTW} height={RSIH} fill={T.panelSoft} rx="3" />
          {[30, 70].map((lvl) => {
            const ry = ((100 - lvl) / 100) * (RSIH - 8) + 4;
            return <line key={lvl} x1={0} x2={PLOTW} y1={ry} y2={ry} stroke={T.faint} strokeWidth="0.8" strokeDasharray="3 4" />;
          })}
          <path d={rsiPath} fill="none" stroke={T.amber} strokeWidth="1.3" />
          <text x={4} y={12} fill={T.faint} fontSize="9.5" fontFamily={T.mono}>
            RSI 14 · {rsiSeries[end] ? rsiSeries[end].toFixed(0) : "—"}
          </text>
        </g>
      )}
    </svg>
  );
}

/* ============ GAME ============ */
/* mode: "training" | "daily"
   daily: fixed seed, one attempt (localStorage lock), forward-only, score + submit + share at end. */
export default function Game({ mode = "training", seed: fixedSeed, challengeId, challengeNum }) {
  const isDaily = mode === "daily";
  const playableDays = isDaily ? DAILY_PLAYABLE_DAYS : 1310;

  const [seed, setSeed] = useState(() => fixedSeed ?? Math.floor(Math.random() * 99999) + 1);
  const scenario = useMemo(() => generateScenario(seed, playableDays), [seed, playableDays]);
  const { candles, ticker } = scenario;

  const START_HOUR = WARMUP_HOURS;
  const END_HOUR = candles.length - 1;
  const START_CASH = 10000;

  const [hour, setHour] = useState(START_HOUR);
  const [tf, setTf] = useState("D");
  const [viewEnd, setViewEnd] = useState(null);
  const [winZoom, setWinZoom] = useState(DEFAULT_WIN);
  const [fitAll, setFitAll] = useState(false);
  const [cash, setCash] = useState(START_CASH);
  const [shares, setShares] = useState(0);
  const [avgCost, setAvgCost] = useState(0);
  const [trades, setTrades] = useState([]);
  const [speed, setSpeed] = useState(0);
  const [showSMA, setShowSMA] = useState(true);
  const [showRSI, setShowRSI] = useState(false);
  const [panel, setPanel] = useState("none");
  const [done, setDone] = useState(false);
  const [btnLock, setBtnLock] = useState(0);
  const [alreadyPlayed, setAlreadyPlayed] = useState(null); // stored result if replayed daily
  const [nickname, setNickname] = useState("");
  const [submitState, setSubmitState] = useState("idle"); // idle | sending | done | error
  const [submitMsg, setSubmitMsg] = useState("");
  const [board, setBoard] = useState(null);
  const [copied, setCopied] = useState(false);
  const [streak, setStreak] = useState(0);
  const [countdownMs, setCountdownMs] = useState(() => msUntilUTCMidnight());

  const timerRef = useRef(null);
  const chartWrapRef = useRef(null);
  const dragRef = useRef(null);
  const equityCurveRef = useRef([START_CASH]);
  const peakRef = useRef(START_CASH);
  const maxDDRef = useRef(0);

  const unit = TIMEFRAMES.find((t) => t.key === tf).unit;
  const view = useMemo(() => aggregate(candles, unit, hour), [candles, unit, hour]);
  const sma20 = useMemo(() => sma(view, 20), [view]);
  const sma50 = useMemo(() => sma(view, 50), [view]);
  const rsiSeries = useMemo(() => rsi(view, 14), [view]);

  const liveIdx = view.length - 1;
  const end = viewEnd == null ? liveIdx : Math.min(viewEnd, liveIdx);
  const scrolled = viewEnd != null && end < liveIdx;

  const fitPad = Math.max(4, Math.ceil(liveIdx * 0.05));
  const effWin = fitAll ? liveIdx + fitPad + 1 : winZoom;
  const futurePad = fitAll ? fitPad : Math.floor(effWin / 2);
  const zoomOut = () => { setFitAll(false); setWinZoom((w) => Math.min(500, Math.round(w * 1.5))); };
  const zoomIn = () => { setFitAll(false); setWinZoom((w) => Math.max(30, Math.round(w / 1.5))); };

  const price = candles[hour].close;
  const equity = cash + shares * price;
  const unrealized = shares !== 0 ? (price - avgCost) * shares : 0;
  const totalRet = ((equity - START_CASH) / START_CASH) * 100;
  const buyHoldRet = ((price - candles[START_HOUR].close) / candles[START_HOUR].close) * 100;
  const maxDDPct = maxDDRef.current * 100;

  /* daily one-attempt lock + anonymous "game started" tracking
     (skipped for daily when locked — viewing a past result isn't a new game) */
  useEffect(() => {
    if (!isDaily) { track("game_started", { mode: "training" }); return; }
    if (typeof window === "undefined") return;
    const stored = localStorage.getItem(`chartrank-played-${challengeId}`);
    if (stored) {
      try { setAlreadyPlayed(JSON.parse(stored)); return; } catch { /* corrupted -> allow replay */ }
    }
    track("game_started", { mode: "daily", challenge_id: challengeId });
  }, [isDaily, challengeId]);

  /* current streak, for display before today's run is complete */
  useEffect(() => {
    if (!isDaily || typeof window === "undefined") return;
    setStreak(displayStreak(readStreak(), challengeId));
  }, [isDaily, challengeId]);

  /* live countdown to 00:00 UTC — only ticks where it's actually shown */
  useEffect(() => {
    if (!isDaily || (!alreadyPlayed && !done)) return;
    const iv = setInterval(() => setCountdownMs(msUntilUTCMidnight()), 1000);
    return () => clearInterval(iv);
  }, [isDaily, alreadyPlayed, done]);

  /* equity curve + max drawdown tracking */
  useEffect(() => {
    const eq = cash + shares * candles[hour].close;
    equityCurveRef.current.push(eq);
    if (eq > peakRef.current) peakRef.current = eq;
    const dd = (peakRef.current - eq) / peakRef.current;
    if (dd > maxDDRef.current) maxDDRef.current = dd;
  }, [hour, cash, shares, candles]);

  /* playback */
  useEffect(() => {
    if (speed === 0 || done) return;
    timerRef.current = setInterval(() => {
      setHour((h) => {
        if (h >= END_HOUR) { setSpeed(0); setDone(true); return h; }
        return Math.min(END_HOUR, h + unit);
      });
    }, 1000 / speed);
    return () => clearInterval(timerRef.current);
  }, [speed, done, END_HOUR, unit]);

  useEffect(() => {
    if (hour >= END_HOUR && !done) { setDone(true); setSpeed(0); }
  }, [hour, END_HOUR, done]);

  /* on finish: persist daily result + lock scorecard buttons 3s + fetch board */
  const result = useMemo(() => {
    if (!done) return null;
    const s = computeScore({ retPct: totalRet, bhPct: buyHoldRet, maxDDPct, trades: trades.length });
    return {
      ...s, retPct: +totalRet.toFixed(2), bhPct: +buyHoldRet.toFixed(2),
      ddPct: +maxDDPct.toFixed(2), trades: trades.length,
      equityCurve: equityCurveRef.current.slice(),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  useEffect(() => {
    if (!done) return;
    setBtnLock(3);
    const iv = setInterval(() => setBtnLock((s) => (s <= 1 ? (clearInterval(iv), 0) : s - 1)), 1000);
    if (result) {
      track("game_completed", { mode, challenge_id: isDaily ? challengeId : undefined });
    }
    if (isDaily && result && typeof window !== "undefined") {
      localStorage.setItem(`chartrank-played-${challengeId}`, JSON.stringify({ ...result, equityCurve: undefined, spark: result.equityCurve.filter((_, i) => i % 20 === 0) }));
      setStreak(bumpStreak(challengeId));
      fetchBoard();
    }
    return () => clearInterval(iv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done]);

  const fetchBoard = async () => {
    try {
      const r = await fetch(`/api/leaderboard?challenge_id=${challengeId}`);
      if (r.ok) setBoard(await r.json());
    } catch { /* board is optional */ }
  };

  const submitScore = async () => {
    if (!result) return;
    setSubmitState("sending");
    try {
      const r = await fetch("/api/leaderboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challenge_id: challengeId, nickname,
          return_pct: result.retPct, bh_pct: result.bhPct,
          drawdown_pct: result.ddPct, trades: result.trades,
        }),
      });
      const j = await r.json();
      if (!r.ok) { setSubmitState("error"); setSubmitMsg(j.error || "failed"); return; }
      setSubmitState("done"); setSubmitMsg("On the board!");
      fetchBoard();
    } catch { setSubmitState("error"); setSubmitMsg("network error"); }
  };

  const copyShare = async (res) => {
    const txt = shareText({
      challengeNum, grade: res.grade, score: res.score,
      retPct: res.retPct, bhPct: res.bhPct, ddPct: res.ddPct,
      trades: res.trades, equityCurve: res.equityCurve || res.spark || [1, 1],
      streak: isDaily ? streak : undefined,
      seed: isDaily ? undefined : seed,
    });
    try { await navigator.clipboard.writeText(txt); setCopied(true); setTimeout(() => setCopied(false), 2000); }
    catch { /* clipboard unavailable */ }
  };

  const play = (s) => { setViewEnd(null); setSpeed(s); };
  const stepCandles = (n) => { setSpeed(0); setViewEnd(null); setHour((h) => Math.min(END_HOUR, h + n * unit)); };
  const changeTf = (key) => { setTf(key); setViewEnd(null); };

  const onPointerDown = (e) => {
    if (!chartWrapRef.current) return;
    chartWrapRef.current.setPointerCapture?.(e.pointerId);
    dragRef.current = { startX: e.clientX, startEnd: end };
  };
  const onPointerMove = (e) => {
    if (!dragRef.current || !chartWrapRef.current) return;
    const rect = chartWrapRef.current.getBoundingClientRect();
    const pxPerCandle = (rect.width * (PLOTW / W)) / effWin;
    const dx = e.clientX - dragRef.current.startX;
    const dCandles = Math.round(dx / pxPerCandle);
    if (dCandles === 0) return;
    setSpeed(0);
    const next = Math.max(10, Math.min(liveIdx, dragRef.current.startEnd - dCandles));
    setViewEnd(next >= liveIdx ? null : next);
  };
  const onPointerUp = () => { dragRef.current = null; };

  const doTrade = useCallback((side, fraction) => {
    if (done) return;
    const p = candles[hour].close;
    if (side === "BUY") {
      const budget = cash * fraction;
      const qty = Math.floor(budget / p);
      if (qty <= 0) return;
      const cost = qty * p;
      const newShares = shares + qty;
      setAvgCost(shares > 0 ? (avgCost * shares + cost) / newShares : p);
      setShares(newShares);
      setCash((c) => c - cost);
      setTrades((t) => [...t, { side: "BUY", qty, price: p, hour, date: candles[hour].date }]);
    } else {
      const qty = fraction === 1 ? shares : Math.floor(shares * fraction);
      if (qty <= 0) return;
      const pnl = (p - avgCost) * qty;
      setShares((s) => s - qty);
      setCash((c) => c + qty * p);
      setTrades((t) => [...t, { side: "SELL", qty, price: p, hour, date: candles[hour].date, pnl }]);
      if (shares - qty === 0) setAvgCost(0);
    }
  }, [done, candles, hour, cash, shares, avgCost]);

  const newScenario = () => {
    if (isDaily) return; // daily is one-shot
    setSeed(Math.floor(Math.random() * 99999) + 1);
    setHour(START_HOUR); setViewEnd(null); setCash(START_CASH); setShares(0);
    setAvgCost(0); setTrades([]); setSpeed(0); setDone(false);
    equityCurveRef.current = [START_CASH]; peakRef.current = START_CASH; maxDDRef.current = 0;
    track("game_started", { mode: "training" });
  };

  const markerTrades = useMemo(
    () => trades.map((t) => ({ ...t, candleIdx: Math.floor(t.hour / unit) })),
    [trades, unit]
  );

  const closedTrades = trades.filter((t) => t.side === "SELL");
  const wins = closedTrades.filter((t) => t.pnl > 0).length;
  const winRate = closedTrades.length ? (wins / closedTrades.length) * 100 : null;

  const btn = (active) => ({
    background: active ? T.amber : T.panelSoft, color: active ? "#0B0E14" : T.dim,
    border: `1px solid ${active ? T.amber : T.border}`,
    borderRadius: 6, padding: "11px 10px", fontFamily: T.mono, fontSize: 11.5,
    fontWeight: active ? 700 : 500, cursor: "pointer", whiteSpace: "nowrap",
    minHeight: 40, boxSizing: "border-box",
  });
  const tradeBtn = (color, solid) => ({
    background: solid ? color : "transparent", color: solid ? "#0B0E14" : color,
    border: `1px solid ${color}`, borderRadius: 6, padding: "12px 0",
    fontFamily: T.mono, fontSize: 11.5, fontWeight: 700, cursor: "pointer", flex: 1, whiteSpace: "nowrap",
    minHeight: 40, boxSizing: "border-box",
  });

  /* ------- already played today: show stored result + board ------- */
  if (isDaily && alreadyPlayed && !done) {
    return (
      <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: T.mono, padding: 16 }}>
        <div style={{ maxWidth: 480, margin: "40px auto" }}>
          <div style={{ background: T.panel, border: `1px solid ${T.amberDim}`, borderRadius: 12, padding: 22 }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: T.amberDim }}>
              DAILY #{challengeNum} · ALREADY PLAYED{streak >= 1 ? ` · 🔥 ${streak} day streak` : ""}
            </div>
            <div style={{ fontSize: 34, fontWeight: 800, color: T.amber, margin: "8px 0" }}>
              Grade {alreadyPlayed.grade} <span style={{ fontSize: 16, color: T.text }}>· {alreadyPlayed.score}</span>
            </div>
            <div style={{ fontSize: 12, color: T.dim, marginBottom: 14 }}>
              You {alreadyPlayed.retPct >= 0 ? "+" : ""}{alreadyPlayed.retPct}% · B&H {alreadyPlayed.bhPct >= 0 ? "+" : ""}{alreadyPlayed.bhPct}% · DD {alreadyPlayed.ddPct}% · {alreadyPlayed.trades} trades
            </div>
            <button style={{ ...btn(true), width: "100%", padding: "10px 0", marginBottom: 8 }} onClick={() => copyShare(alreadyPlayed)}>
              {copied ? "Copied ✓" : "📋 Copy share card"}
            </button>
            <BoardView board={board} onLoad={fetchBoard} btn={btn} />
            <div style={{ fontSize: 11, color: T.faint, marginTop: 12 }}>
              Next chart in {fmtCountdown(countdownMs)}. Meanwhile — <a href="/training" style={{ color: T.amber }}>train on unlimited charts</a>.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: "100vh", background: T.bg, color: T.text, fontFamily: T.mono, padding: 10 }}>
      <div style={{ maxWidth: 1000, margin: "0 auto" }}>

        {/* HEADER */}
        <div style={{
          display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8,
          background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: "8px 14px", marginBottom: 8,
        }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 700, color: T.amber, letterSpacing: 1 }}>
              {ticker} <span style={{ color: T.dim, fontWeight: 400, fontSize: 12 }}>{fmtDateTime(candles[hour].date)}</span>
            </div>
            <div style={{ fontSize: 9.5, color: T.faint, letterSpacing: 1.5 }}>
              {isDaily ? `RATED · DAILY #${challengeNum} · ONE ATTEMPT` : `TRAINING · SEED ${seed}`} · {(((hour - START_HOUR) / (END_HOUR - START_HOUR)) * 100).toFixed(0)}%
              {isDaily && streak >= 1 && <span style={{ color: T.amber }}> · 🔥 {streak} day streak</span>}
            </div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 17, fontWeight: 700 }}>
              {fmt$(equity)}{" "}
              <span style={{ fontSize: 12, color: totalRet >= 0 ? T.up : T.down }}>
                {totalRet >= 0 ? "▲" : "▼"}{Math.abs(totalRet).toFixed(2)}%
              </span>
            </div>
            <div style={{ fontSize: 10, color: T.dim }}>
              B&H {buyHoldRet >= 0 ? "+" : ""}{buyHoldRet.toFixed(1)}% · DD {maxDDPct.toFixed(1)}%{winRate !== null ? ` · win ${winRate.toFixed(0)}%` : ""}
            </div>
          </div>
          {!isDaily && <button style={{ ...btn(false), color: T.amber, borderColor: T.amberDim }} onClick={newScenario}>↻ New</button>}
        </div>

        {/* CHART PANEL */}
        <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
            <div style={{ display: "flex", gap: 5, alignItems: "center" }}>
              <div style={{ display: "flex", gap: 3, background: T.panelSoft, border: `1px solid ${T.border}`, borderRadius: 7, padding: 3 }}>
                {TIMEFRAMES.map((t) => (
                  <button key={t.key} onClick={() => changeTf(t.key)}
                    style={{
                      background: tf === t.key ? T.amber : "transparent",
                      color: tf === t.key ? "#0B0E14" : T.dim,
                      border: "none", borderRadius: 5, padding: "11px 11px",
                      fontFamily: T.mono, fontSize: 12, fontWeight: 700, cursor: "pointer",
                      minHeight: 40, boxSizing: "border-box",
                    }}>
                    {t.key}
                  </button>
                ))}
              </div>
              <button style={btn(false)} onClick={zoomIn}>+</button>
              <button style={btn(false)} onClick={zoomOut}>−</button>
              <button style={btn(fitAll)} onClick={() => setFitAll((v) => !v)}>⤢ Fit</button>
            </div>
            <div style={{ display: "flex", gap: 5 }}>
              <button style={btn(showSMA)} onClick={() => setShowSMA((v) => !v)}>SMA</button>
              <button style={btn(showRSI)} onClick={() => setShowRSI((v) => !v)}>RSI</button>
              <button style={btn(panel === "log")} onClick={() => setPanel((p) => (p === "log" ? "none" : "log"))}>Log {trades.length ? `(${trades.length})` : ""}</button>
              <button style={btn(panel === "patterns")} onClick={() => setPanel((p) => (p === "patterns" ? "none" : "patterns"))}>Patterns</button>
            </div>
          </div>

          <div
            ref={chartWrapRef}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove}
            onPointerUp={onPointerUp} onPointerCancel={onPointerUp}
            style={{ touchAction: "pan-y", cursor: "grab", userSelect: "none" }}
          >
            <Chart
              candles={view} end={end} tfKey={tf} win={effWin} futurePad={futurePad}
              sma20={sma20} sma50={sma50} rsiSeries={rsiSeries}
              trades={markerTrades} showSMA={showSMA} showRSI={showRSI}
            />
          </div>

          <div style={{
            marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.border}`,
            display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center",
          }}>
            <button style={btn(speed === 0)} onClick={() => setSpeed(0)}>⏸</button>
            <button style={btn(false)} onClick={() => stepCandles(1)}>+1 {tf}</button>
            <button style={btn(false)} onClick={() => stepCandles(5)}>+5</button>
            <button style={btn(speed === 1)} onClick={() => play(1)}>▶ 1×</button>
            <button style={btn(speed === 4)} onClick={() => play(4)}>▶▶ 4×</button>
            <button style={btn(speed === 12)} onClick={() => play(12)}>⏩ 12×</button>
            {scrolled && <button style={btn(true)} onClick={() => setViewEnd(null)}>Now ⇥</button>}
          </div>

          <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.border}` }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 4, fontSize: 10.5, color: T.dim, marginBottom: 7 }}>
              <span>Cash <span style={{ color: T.text }}>{fmt$0(cash)}</span></span>
              <span>Pos <span style={{ color: T.text }}>{shares} sh{shares ? ` @ ${avgCost.toFixed(2)}` : ""}</span></span>
              <span>Unrl <span style={{ color: unrealized > 0 ? T.up : unrealized < 0 ? T.down : T.text }}>{shares ? fmt$0(unrealized) : "—"}</span></span>
              <span>Px <span style={{ color: T.text }}>{price.toFixed(2)}</span></span>
            </div>
            <div style={{ display: "flex", gap: 5 }}>
              <button style={tradeBtn(T.up, false)} onClick={() => doTrade("BUY", 0.25)}>B 25%</button>
              <button style={tradeBtn(T.up, false)} onClick={() => doTrade("BUY", 0.5)}>B 50%</button>
              <button style={tradeBtn(T.up, true)} onClick={() => doTrade("BUY", 1)}>BUY MAX</button>
              <button style={tradeBtn(T.down, false)} onClick={() => doTrade("SELL", 0.25)}>S 25%</button>
              <button style={tradeBtn(T.down, false)} onClick={() => doTrade("SELL", 0.5)}>S 50%</button>
              <button style={tradeBtn(T.down, true)} onClick={() => doTrade("SELL", 1)}>SELL ALL</button>
            </div>
          </div>
        </div>

        {panel === "log" && (
          <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginTop: 8, maxHeight: 220, overflowY: "auto" }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: T.amberDim, marginBottom: 8 }}>
              TRADE LOG {winRate !== null && `· WIN ${winRate.toFixed(0)}%`}
            </div>
            {trades.length === 0 && (
              <div style={{ fontSize: 11.5, color: T.faint, lineHeight: 1.6 }}>
                No trades yet. Check the weekly trend, find your setup on the daily, time the entry on 4H.
              </div>
            )}
            {[...trades].reverse().map((t, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "4px 0", borderBottom: `1px solid ${T.border}` }}>
                <span style={{ color: t.side === "BUY" ? T.up : T.down, fontWeight: 700 }}>{t.side}</span>
                <span style={{ color: T.dim }}>{t.qty} @ {t.price.toFixed(2)}</span>
                <span style={{ color: T.dim }}>{fmtDate(t.date).slice(2)}</span>
                <span style={{ color: t.pnl == null ? T.faint : t.pnl >= 0 ? T.up : T.down }}>
                  {t.pnl == null ? "" : (t.pnl >= 0 ? "+" : "") + t.pnl.toFixed(0)}
                </span>
              </div>
            ))}
          </div>
        )}

        {panel === "patterns" && (
          <div style={{ background: T.panel, border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginTop: 8, maxHeight: 260, overflowY: "auto" }}>
            <div style={{ fontSize: 10, letterSpacing: 2, color: T.amberDim, marginBottom: 8 }}>PATTERN CHEAT SHEET</div>
            {PATTERNS.map((p) => (
              <div key={p.name} style={{ marginBottom: 9 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: T.amber }}>{p.name}</div>
                <div style={{ fontSize: 11, color: T.dim, lineHeight: 1.5 }}>{p.tip}</div>
              </div>
            ))}
          </div>
        )}

        {/* END-OF-RUN SCORECARD */}
        {done && result && (
          <div style={{
            position: "fixed", inset: 0, background: "rgba(6,8,12,0.86)", display: "flex",
            flexDirection: "column", alignItems: "center", zIndex: 50, padding: "16px 16px 32px", overflowY: "auto",
          }}>
            <div style={{ background: T.panel, border: `1px solid ${T.amberDim}`, borderRadius: 12, padding: 22, maxWidth: 440, width: "100%", marginTop: "auto" }}>
              <div style={{ fontSize: 10, letterSpacing: 2, color: T.amberDim }}>
                {isDaily ? `DAILY #${challengeNum} · RESULT` : `TRAINING RUN · RESULT · SEED ${seed}`}
              </div>
              <div style={{ fontSize: 34, fontWeight: 800, color: T.amber, margin: "6px 0 2px" }}>
                Grade {result.grade} <span style={{ fontSize: 16, color: T.text }}>· {result.score} pts</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 6, fontSize: 12.5, margin: "12px 0" }}>
                <div style={{ color: T.dim }}>Your return</div>
                <div style={{ color: result.retPct >= 0 ? T.up : T.down, fontWeight: 700 }}>{result.retPct >= 0 ? "+" : ""}{result.retPct}%</div>
                <div style={{ color: T.dim }}>Buy & hold</div>
                <div style={{ color: result.bhPct >= 0 ? T.up : T.down }}>{result.bhPct >= 0 ? "+" : ""}{result.bhPct}%</div>
                <div style={{ color: T.dim }}>Max drawdown</div><div>{result.ddPct}%</div>
                <div style={{ color: T.dim }}>Trades</div><div>{result.trades}</div>
              </div>
              <div style={{ fontSize: 11, color: T.dim, lineHeight: 1.6, marginBottom: 14, borderLeft: `2px solid ${T.amberDim}`, paddingLeft: 10 }}>
                {scoreNotes({ retPct: result.retPct, bhPct: result.bhPct, maxDDPct: result.ddPct, trades: result.trades }).map((n, i) => (
                  <div key={i}>{n}</div>
                ))}
              </div>

              <button
                disabled={btnLock > 0}
                style={{ ...btn(true), width: "100%", padding: "10px 0", marginBottom: 8, opacity: btnLock > 0 ? 0.35 : 1 }}
                onClick={() => btnLock === 0 && copyShare(result)}
              >
                {btnLock > 0 ? `📋 Copy share card (${btnLock})` : copied ? "Copied ✓" : "📋 Copy share card"}
              </button>

              {isDaily && (
                <div style={{ marginBottom: 8 }}>
                  {submitState !== "done" ? (
                    <div style={{ display: "flex", gap: 6 }}>
                      <input
                        value={nickname}
                        onChange={(e) => setNickname(e.target.value)}
                        placeholder="nickname"
                        maxLength={20}
                        style={{
                          flex: 1, background: T.panelSoft, border: `1px solid ${T.border}`,
                          borderRadius: 6, color: T.text, fontFamily: T.mono, fontSize: 12, padding: "11px 10px",
                          minHeight: 40, boxSizing: "border-box",
                        }}
                      />
                      <button
                        disabled={btnLock > 0 || nickname.trim().length < 2 || submitState === "sending"}
                        style={{ ...btn(false), opacity: btnLock > 0 || nickname.trim().length < 2 ? 0.4 : 1 }}
                        onClick={submitScore}
                      >
                        {submitState === "sending" ? "…" : "Post to board"}
                      </button>
                    </div>
                  ) : (
                    <div style={{ fontSize: 11.5, color: T.up }}>✓ {submitMsg}</div>
                  )}
                  {submitState === "error" && <div style={{ fontSize: 11, color: T.down, marginTop: 4 }}>{submitMsg}</div>}
                </div>
              )}

              {isDaily && <BoardView board={board} onLoad={fetchBoard} btn={btn} />}

              {!isDaily && (
                <button
                  disabled={btnLock > 0}
                  style={{ ...btn(false), width: "100%", padding: "10px 0", opacity: btnLock > 0 ? 0.35 : 1 }}
                  onClick={() => btnLock === 0 && newScenario()}
                >
                  {btnLock > 0 ? `New scenario (${btnLock})` : "New scenario"}
                </button>
              )}
              {isDaily && (
                <div style={{ fontSize: 11, color: T.faint, marginTop: 10 }}>
                  One attempt per day — next chart in {fmtCountdown(countdownMs)}. <a href="/training" style={{ color: T.amber }}>Keep training →</a>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BoardView({ board, onLoad, btn }) {
  useEffect(() => { if (!board) onLoad(); /* eslint-disable-next-line */ }, []);
  if (!board) return <div style={{ fontSize: 11, color: "#4A5164" }}>Loading leaderboard…</div>;
  return (
    <div style={{ marginTop: 6 }}>
      <div style={{ fontSize: 10, letterSpacing: 2, color: "#8A6526", marginBottom: 6 }}>
        TODAY'S BOARD · {board.players} PLAYER{board.players === 1 ? "" : "S"}
      </div>
      <div style={{ maxHeight: 180, overflowY: "auto" }}>
        {board.rows.length === 0 && <div style={{ fontSize: 11, color: "#4A5164" }}>Be the first on the board.</div>}
        {board.rows.map((r, i) => (
          <div key={i} style={{ display: "flex", justifyContent: "space-between", fontSize: 11, padding: "3px 0", borderBottom: "1px solid #222938", color: "#D6DAE3" }}>
            <span style={{ color: i < 3 ? "#E8A33D" : "#7A8294", width: 24 }}>{i + 1}.</span>
            <span style={{ flex: 1 }}>{r.nickname}</span>
            <span style={{ color: "#7A8294", marginRight: 10 }}>{r.return_pct >= 0 ? "+" : ""}{r.return_pct}%</span>
            <span style={{ fontWeight: 700 }}>{r.score}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
