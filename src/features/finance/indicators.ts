import type { Candle } from "./market/types";

/**
 * Technical indicator math for the Finance chart. Every function returns one value per input bar,
 * aligned by index, with `null` where the indicator is not defined yet (warm-up), so nothing is ever
 * drawn from partial windows.
 */

export type Series = (number | null)[];

/** Simple moving average. */
export function sma(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

/** Exponential moving average, seeded with the SMA of the first `period` values. */
export function ema(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += values[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

/** EMA over a series that starts with nulls (used for signal lines). */
function emaOfSeries(series: Series, period: number): Series {
  const start = series.findIndex((v) => v !== null);
  const out: Series = new Array(series.length).fill(null);
  if (start < 0) return out;
  const tail = ema(series.slice(start) as number[], period);
  for (let i = 0; i < tail.length; i++) out[start + i] = tail[i];
  return out;
}

function smaOfSeries(series: Series, period: number): Series {
  const start = series.findIndex((v) => v !== null);
  const out: Series = new Array(series.length).fill(null);
  if (start < 0) return out;
  const tail = sma(series.slice(start) as number[], period);
  for (let i = 0; i < tail.length; i++) out[start + i] = tail[i];
  return out;
}

/** Percentage change over a fixed number of bars. */
export function roc(closes: number[], period = 12): Series {
  return closes.map((close, i) => {
    const base = closes[i - period];
    return base === undefined || base === 0 ? null : ((close - base) / base) * 100;
  });
}

function wilder(values: number[], period: number): Series {
  const out: Series = new Array(values.length).fill(null);
  if (values.length < period) return out;
  let average = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = average;
  for (let i = period; i < values.length; i++) {
    average += (values[i] - average) / period;
    out[i] = average;
  }
  return out;
}

/** Wilder's directional movement: ADX measures strength; +DI and −DI indicate direction. */
export function directionalMovement(candles: Candle[], period = 14): { adx: Series; plus: Series; minus: Series } {
  if (!candles.length) return { adx: [], plus: [], minus: [] };
  const following = candles.slice(1);
  const movement = following.map((c, i) => {
    const up = c.high - candles[i].high;
    const down = candles[i].low - c.low;
    return { plus: up > Math.max(0, down) ? up : 0, minus: down > Math.max(0, up) ? down : 0 };
  });
  const range = wilder(trueRange(candles).slice(1), period);
  const di = (side: "plus" | "minus"): Series => [
    null,
    ...wilder(movement.map((m) => m[side]), period).map((value, i) => value === null ? null : range[i] ? (value / range[i]) * 100 : 0),
  ];
  const plus = di("plus");
  const minus = di("minus");
  const dx = plus.slice(period).map((p, j) => {
    const m = minus[j + period] ?? 0;
    const sum = (p ?? 0) + m;
    return sum ? (Math.abs((p ?? 0) - m) / sum) * 100 : 0;
  });
  return { plus, minus, adx: [...Array<null>(Math.min(period, candles.length)).fill(null), ...wilder(dx, period)] };
}

/** Highest high and lowest low of the trailing window. */
export function donchian(candles: Candle[], period = 20): Bands {
  const upper: Series = new Array(candles.length).fill(null);
  const lower: Series = new Array(candles.length).fill(null);
  const middle: Series = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      high = Math.max(high, candles[j].high);
      low = Math.min(low, candles[j].low);
    }
    upper[i] = high;
    lower[i] = low;
    middle[i] = (high + low) / 2;
  }
  return { upper, middle, lower };
}

/** Williams %R is raw stochastic %K shifted from [0, 100] into [−100, 0]. */
export function williamsR(candles: Candle[], period = 14): Series {
  return stochastic(candles, period, 1, 1).k.map((k) => k === null ? null : k - 100);
}

/** Money flow index: volume-weighted typical-price moves, with complete volume windows only. */
export function mfi(candles: Candle[], period = 14): Series {
  const typical = candles.map((c) => (c.high + c.low + c.close) / 3);
  return candles.map((_, i) => {
    if (i < period) return null;
    let positive = 0;
    let negative = 0;
    for (let j = i - period + 1; j <= i; j++) {
      const volume = candles[j].volume;
      if (volume === undefined) return null;
      if (typical[j] > typical[j - 1]) positive += typical[j] * volume;
      else if (typical[j] < typical[j - 1]) negative += typical[j] * volume;
    }
    return positive + negative > 0 ? (positive / (positive + negative)) * 100 : 50;
  });
}

/** Relative Strength Index with Wilder's smoothing. */
export function rsi(closes: number[], period = 14): Series {
  const out: Series = new Array(closes.length).fill(null);
  if (closes.length <= period) return out;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  const value = () => (loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss));
  out[period] = value();
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
    out[i] = value();
  }
  return out;
}

export interface Macd {
  macd: Series;
  signal: Series;
  histogram: Series;
}

/** MACD line (fast EMA − slow EMA), its signal EMA and their difference. */
export function macd(closes: number[], fast = 12, slow = 26, signalPeriod = 9): Macd {
  const f = ema(closes, fast);
  const s = ema(closes, slow);
  const line: Series = closes.map((_, i) => (f[i] !== null && s[i] !== null ? (f[i] as number) - (s[i] as number) : null));
  const signal = emaOfSeries(line, signalPeriod);
  const histogram: Series = line.map((v, i) => (v !== null && signal[i] !== null ? v - (signal[i] as number) : null));
  return { macd: line, signal, histogram };
}

export interface Bands {
  upper: Series;
  middle: Series;
  lower: Series;
}

/** Bollinger Bands: SMA ± `mult` population standard deviations. */
export function bollinger(closes: number[], period = 20, mult = 2): Bands {
  const middle = sma(closes, period);
  const upper: Series = new Array(closes.length).fill(null);
  const lower: Series = new Array(closes.length).fill(null);
  for (let i = period - 1; i < closes.length; i++) {
    const mean = middle[i] as number;
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) variance += (closes[j] - mean) ** 2;
    const sd = Math.sqrt(variance / period);
    upper[i] = mean + mult * sd;
    lower[i] = mean - mult * sd;
  }
  return { upper, middle, lower };
}

/**
 * Volume-weighted average price of the typical price, restarted whenever `anchor` changes
 * (a new session, month or year). Bars without volume give null.
 */
export function vwap(candles: Candle[], anchor: (candle: Candle) => string | number): Series {
  const out: Series = new Array(candles.length).fill(null);
  let key: string | number | undefined;
  let pv = 0;
  let volume = 0;
  candles.forEach((c, i) => {
    const k = anchor(c);
    if (k !== key) {
      key = k;
      pv = 0;
      volume = 0;
    }
    if (c.volume === undefined) return;
    pv += ((c.high + c.low + c.close) / 3) * c.volume;
    volume += c.volume;
    if (volume > 0) out[i] = pv / volume;
  });
  return out;
}

/** True range of each bar against the previous close. */
export function trueRange(candles: Candle[]): number[] {
  return candles.map((c, i) => (i === 0 ? c.high - c.low : Math.max(c.high - c.low, Math.abs(c.high - candles[i - 1].close), Math.abs(c.low - candles[i - 1].close))));
}

/** Average True Range with Wilder's smoothing. */
export function atr(candles: Candle[], period = 14): Series {
  const out: Series = new Array(candles.length).fill(null);
  if (candles.length < period) return out;
  const tr = trueRange(candles);
  let prev = 0;
  for (let i = 0; i < period; i++) prev += tr[i];
  prev /= period;
  out[period - 1] = prev;
  for (let i = period; i < candles.length; i++) {
    prev = (prev * (period - 1) + tr[i]) / period;
    out[i] = prev;
  }
  return out;
}

export interface Stochastic {
  k: Series;
  d: Series;
}

/** Slow stochastic oscillator: raw %K over `period`, smoothed by `smoothK`, with %D as its `smoothD` average. */
export function stochastic(candles: Candle[], period = 14, smoothK = 3, smoothD = 3): Stochastic {
  const raw: Series = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      high = Math.max(high, candles[j].high);
      low = Math.min(low, candles[j].low);
    }
    raw[i] = high === low ? 50 : ((candles[i].close - low) / (high - low)) * 100;
  }
  const k = smaOfSeries(raw, smoothK);
  return { k, d: smaOfSeries(k, smoothD) };
}

export interface Ichimoku {
  tenkan: Series;
  kijun: Series;
  /** Leading spans are projected `displacement` bars ahead, so these arrays are that much longer than the input. */
  spanA: Series;
  spanB: Series;
  /** Close plotted `displacement` bars back. */
  chikou: Series;
  displacement: number;
}

function midpoint(candles: Candle[], period: number): Series {
  const out: Series = new Array(candles.length).fill(null);
  for (let i = period - 1; i < candles.length; i++) {
    let high = -Infinity;
    let low = Infinity;
    for (let j = i - period + 1; j <= i; j++) {
      high = Math.max(high, candles[j].high);
      low = Math.min(low, candles[j].low);
    }
    out[i] = (high + low) / 2;
  }
  return out;
}

/** Ichimoku Kinko Hyo with the standard 9 / 26 / 52 windows and a 26-bar displacement. */
export function ichimoku(candles: Candle[], conversion = 9, base = 26, spanPeriod = 52, displacement = 26): Ichimoku {
  const n = candles.length;
  const tenkan = midpoint(candles, conversion);
  const kijun = midpoint(candles, base);
  const b = midpoint(candles, spanPeriod);
  const spanA: Series = new Array(n + displacement).fill(null);
  const spanB: Series = new Array(n + displacement).fill(null);
  const chikou: Series = new Array(n).fill(null);
  for (let i = 0; i < n; i++) {
    if (tenkan[i] !== null && kijun[i] !== null) spanA[i + displacement] = ((tenkan[i] as number) + (kijun[i] as number)) / 2;
    if (b[i] !== null) spanB[i + displacement] = b[i];
    if (i - displacement >= 0) chikou[i - displacement] = candles[i].close;
  }
  return { tenkan, kijun, spanA, spanB, chikou, displacement };
}

/** Simple per-bar returns of closes: `out[i] = closes[i] / closes[i-1] - 1`, null on the first bar and after a zero close. */
export function returns(closes: number[]): Series {
  return closes.map((close, i) => {
    const prev = closes[i - 1];
    return i === 0 || !prev ? null : close / prev - 1;
  });
}

/** Sample standard deviation of the defined returns, in the bar's own unit (daily bars → daily volatility). */
export function volatility(closes: number[]): number | null {
  const r = returns(closes).filter((v): v is number => v !== null);
  if (r.length < 2) return null;
  const mean = r.reduce((a, b) => a + b, 0) / r.length;
  return Math.sqrt(r.reduce((sum, v) => sum + (v - mean) ** 2, 0) / (r.length - 1));
}

export interface Drawdown {
  /** Worst peak-to-trough decline, as a negative fraction (−0.32 = −32 %); 0 when the series only rose. */
  depth: number;
  peakIndex: number;
  troughIndex: number;
}

/** Deepest drawdown of the close series and the bars it ran between. */
export function maxDrawdown(closes: number[]): Drawdown {
  let peak = -Infinity;
  let peakIndex = 0;
  const worst: Drawdown = { depth: 0, peakIndex: 0, troughIndex: 0 };
  closes.forEach((close, i) => {
    if (close > peak) {
      peak = close;
      peakIndex = i;
    }
    const depth = peak > 0 ? close / peak - 1 : 0;
    if (depth < worst.depth) Object.assign(worst, { depth, peakIndex, troughIndex: i });
  });
  return worst;
}

export interface RiskSummary {
  /** Total close-to-close return of the series, as a fraction. */
  periodReturn: number | null;
  /** Volatility annualized by `barsPerYear`, as a fraction. */
  annualizedVolatility: number | null;
  /** Mean return per bar annualized, as a fraction. */
  annualizedReturn: number | null;
  /** Annualized mean return over annualized volatility (a Sharpe ratio with a zero risk-free rate); null while undefined. */
  sharpe: number | null;
  drawdown: Drawdown;
}

/** Risk/return summary over the whole window; `barsPerYear` scales the per-bar stats to a year. */
export function riskSummary(closes: number[], barsPerYear: number): RiskSummary {
  const r = returns(closes).filter((v): v is number => v !== null);
  const periodReturn = closes.length >= 2 && closes[0] ? closes[closes.length - 1] / closes[0] - 1 : null;
  const vol = volatility(closes);
  const mean = r.length ? r.reduce((a, b) => a + b, 0) / r.length : null;
  const annualizedReturn = mean === null ? null : mean * barsPerYear;
  const annualizedVolatility = vol === null ? null : vol * Math.sqrt(barsPerYear);
  const sharpe = annualizedReturn === null || !annualizedVolatility ? null : annualizedReturn / annualizedVolatility;
  return { periodReturn, annualizedReturn, annualizedVolatility, sharpe, drawdown: maxDrawdown(closes) };
}

/** Pearson correlation of two close series over their shared tail; null when there are fewer than `min` paired returns. */
export function correlation(a: number[], b: number[], min = 10): number | null {
  const ra = returns(a).slice(-Math.min(a.length, b.length));
  const rb = returns(b).slice(-Math.min(a.length, b.length));
  const x: number[] = [];
  const y: number[] = [];
  ra.forEach((v, i) => {
    if (v !== null && rb[i] !== null) {
      x.push(v);
      y.push(rb[i] as number);
    }
  });
  if (x.length < min) return null;
  const mx = x.reduce((s, v) => s + v, 0) / x.length;
  const my = y.reduce((s, v) => s + v, 0) / y.length;
  let cov = 0;
  let vx = 0;
  let vy = 0;
  x.forEach((v, i) => {
    const dx = v - mx;
    const dy = (y[i] as number) - my;
    cov += dx * dy;
    vx += dx * dx;
    vy += dy * dy;
  });
  return vx > 0 && vy > 0 ? cov / Math.sqrt(vx * vy) : null;
}

/** Last defined value of a series, for the readout panels. */
export function lastValue(series: Series): number | null {
  for (let i = series.length - 1; i >= 0; i--) if (series[i] !== null) return series[i];
  return null;
}
