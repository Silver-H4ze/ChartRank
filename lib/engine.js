/* ChartRank market engine — seeded, deterministic, timeframe-resampled.
   Same seed => same market for every player on Earth. That's the anti-luck core. */

export const HOURS_PER_DAY = 8; // trading session 09:00–16:00
export const WARMUP_HOURS = 2400; // history before play starts (weekly SMA50 needs it)

export const TIMEFRAMES = [
  { key: "1H", unit: 1 },
  { key: "4H", unit: 4 },
  { key: "D", unit: HOURS_PER_DAY },
  { key: "W", unit: HOURS_PER_DAY * 5 },
];

export const TICKERS = ["NILE", "ORYX", "DUNE", "ZMLK", "HRZN", "LOTS", "SFNX", "KMET"];

export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* Generate a full scenario. playableDays controls session length:
   daily challenge ~120 days (a quick 3–5 min game), training ~1310 days (~5 yrs). */
export function generateScenario(seed, playableDays = 1310) {
  const rnd = mulberry32(seed);
  const gauss = () => {
    let u = 0, v = 0;
    while (u === 0) u = rnd();
    while (v === 0) v = rnd();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };

  const ticker = TICKERS[Math.floor(rnd() * TICKERS.length)];
  const n = WARMUP_HOURS + playableDays * HOURS_PER_DAY;
  let price = 25 + rnd() * 140;
  const baseVol = 0.0035 + rnd() * 0.0045;
  let drift = 0, vol = baseVol, regimeLeft = 0;
  const baseVolume = 30000 + rnd() * 250000;

  const startYear = 2012 + Math.floor(rnd() * 9);
  const d = new Date(Date.UTC(startYear, Math.floor(rnd() * 12), 1 + Math.floor(rnd() * 27)));
  while (d.getUTCDay() === 0 || d.getUTCDay() === 6) d.setUTCDate(d.getUTCDate() + 1);
  let hourOfDay = 0;

  const candles = [];
  for (let i = 0; i < n; i++) {
    if (regimeLeft <= 0) {
      const r = rnd();
      if (r < 0.30) drift = 0.0004 + rnd() * 0.0005;
      else if (r < 0.55) drift = -(0.0004 + rnd() * 0.0005);
      else if (r < 0.90) drift = (rnd() - 0.5) * 0.00012;
      else drift = (rnd() < 0.5 ? 1 : -1) * (0.001 + rnd() * 0.001);
      regimeLeft = 90 + Math.floor(rnd() * 420);
      vol = baseVol * (0.6 + rnd() * 1.4);
    }
    regimeLeft--;

    const ret = drift + vol * gauss();
    const open = price;
    const close = Math.max(1, open * (1 + ret));
    const hi = Math.max(open, close) * (1 + Math.abs(vol * gauss()) * 0.55);
    const lo = Math.min(open, close) * (1 - Math.abs(vol * gauss()) * 0.55);
    const volume = Math.round(baseVolume * (0.5 + rnd()) * (1 + Math.abs(ret) * 180));

    const ts = new Date(d);
    ts.setUTCHours(9 + hourOfDay);
    candles.push({ date: ts, open, high: hi, low: lo, close, volume });
    price = close;

    hourOfDay++;
    if (hourOfDay >= HOURS_PER_DAY) {
      hourOfDay = 0;
      do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
    }
  }
  return { ticker, candles, seed };
}

/* Resample base 1h candles into the selected timeframe, up to endHour inclusive. */
export function aggregate(base, unit, endHour) {
  const out = [];
  for (let s = 0; s <= endHour; s += unit) {
    const e = Math.min(endHour, s + unit - 1);
    let h = -Infinity, l = Infinity, v = 0;
    for (let k = s; k <= e; k++) {
      h = Math.max(h, base[k].high);
      l = Math.min(l, base[k].low);
      v += base[k].volume;
    }
    out.push({ date: base[s].date, open: base[s].open, high: h, low: l, close: base[e].close, volume: v, forming: e - s + 1 < unit });
  }
  return out;
}

export function sma(arr, period) {
  const out = new Array(arr.length).fill(null);
  let sum = 0;
  for (let i = 0; i < arr.length; i++) {
    sum += arr[i].close;
    if (i >= period) sum -= arr[i - period].close;
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function rsi(arr, period = 14) {
  const out = new Array(arr.length).fill(null);
  let avgG = 0, avgL = 0;
  for (let i = 1; i < arr.length; i++) {
    const ch = arr[i].close - arr[i - 1].close;
    const g = Math.max(ch, 0), l = Math.max(-ch, 0);
    if (i <= period) {
      avgG += g / period; avgL += l / period;
      if (i === period) out[i] = 100 - 100 / (1 + (avgL === 0 ? 100 : avgG / avgL));
    } else {
      avgG = (avgG * (period - 1) + g) / period;
      avgL = (avgL * (period - 1) + l) / period;
      out[i] = 100 - 100 / (1 + (avgL === 0 ? 100 : avgG / avgL));
    }
  }
  return out;
}

/* ---------- formatting ---------- */
export const fmt$ = (v) => (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const fmt$0 = (v) => (v < 0 ? "-$" : "$") + Math.abs(v).toLocaleString("en-US", { maximumFractionDigits: 0 });
export const fmtDate = (dt) => dt.toISOString().slice(0, 10);
export const fmtDateTime = (dt) => dt.toISOString().slice(0, 10) + " " + String(dt.getUTCHours()).padStart(2, "0") + ":00";
export const fmtAxis = (dt, tfKey) => {
  const iso = dt.toISOString();
  if (tfKey === "1H" || tfKey === "4H") return iso.slice(5, 10) + " " + iso.slice(11, 13) + "h";
  if (tfKey === "D") return iso.slice(2, 10);
  return iso.slice(0, 7);
};
export const fmtVol = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : (v / 1e3).toFixed(0) + "K");
