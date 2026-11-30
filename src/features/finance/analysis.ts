import { atr, bollinger, directionalMovement, donchian, ema, ichimoku, macd, mfi, roc, rsi, sma, stochastic, vwap, williamsR, type Bands, type Ichimoku, type Macd, type RiskSummary, type Series, type Stochastic, riskSummary } from "./indicators";
import type { Candle, Interval } from "./market/types";

/** Every indicator the chart can draw, computed once per dataset and shared by the chart and the readouts. */
export interface Analysis {
  sma20: Series;
  ema12: Series;
  ema26: Series;
  ema20: Series;
  ema50: Series;
  ema200: Series;
  sma50: Series;
  sma200: Series;
  risk: RiskSummary;
  bb: Bands;
  vwap: Series;
  atr: Series;
  rsi: Series;
  macd: Macd;
  stoch: Stochastic;
  ichimoku: Ichimoku;
  volumeAvg: Series;
  dmi: ReturnType<typeof directionalMovement>;
  donchian: Bands;
  roc: Series;
  williams: Series;
  mfi: Series;
}

export type VwapAnchor = "day" | "week" | "month" | "year";

/** VWAP restarts each session on intraday bars; on longer bars a session is one bar, so the anchor widens with the interval. */
export function vwapAnchor(interval: Interval): VwapAnchor {
  return interval === "5m" || interval === "30m" ? "day" : interval === "1h" || interval === "4h" ? "week" : interval === "1d" ? "month" : "year";
}

function anchorKey(anchor: VwapAnchor): (candle: Candle) => string | number {
  if (anchor === "day") return (c) => Math.floor(c.time / 86_400);
  // Unix day 0 was a Thursday; shifting by three days starts weeks on Monday.
  if (anchor === "week") return (c) => Math.floor((c.time / 86_400 + 3) / 7);
  const length = anchor === "month" ? 7 : 4;
  return (c) => new Date(c.time * 1000).toISOString().slice(0, length);
}

export const INTERVAL_SECONDS: Record<Interval, number> = { "5m": 300, "30m": 1800, "1h": 3600, "4h": 14_400, "1d": 86_400, "1w": 604_800 };

/** Bars in a calendar year for each interval; daily bars annualize on ~252 trading days. */
export function barsPerYear(interval: Interval): number {
  return interval === "1d" ? 252 : interval === "1w" ? 52 : (365.25 * 86_400) / INTERVAL_SECONDS[interval];
}

/** Average volume of the trailing `period` bars; null while any of them has no reported volume. */
function volumeAverage(candles: Candle[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(candles.length).fill(null);
  let sum = 0;
  let known = 0;
  for (let i = 0; i < candles.length; i++) {
    const added = candles[i].volume;
    if (added !== undefined) {
      sum += added;
      known++;
    }
    const dropped = i >= period ? candles[i - period].volume : undefined;
    if (dropped !== undefined) {
      sum -= dropped;
      known--;
    }
    if (i >= period - 1 && known === period) out[i] = sum / period;
  }
  return out;
}

export function analyze(candles: Candle[], interval: Interval): Analysis {
  const closes = candles.map((c) => c.close);
  return {
    sma20: sma(closes, 20),
    ema12: ema(closes, 12),
    ema26: ema(closes, 26),
    ema20: ema(closes, 20),
    ema50: ema(closes, 50),
    ema200: ema(closes, 200),
    sma50: sma(closes, 50),
    sma200: sma(closes, 200),
    risk: riskSummary(closes, barsPerYear(interval)),
    bb: bollinger(closes, 20, 2),
    vwap: vwap(candles, anchorKey(vwapAnchor(interval))),
    atr: atr(candles, 14),
    rsi: rsi(closes, 14),
    macd: macd(closes, 12, 26, 9),
    stoch: stochastic(candles, 14, 3, 3),
    ichimoku: ichimoku(candles),
    volumeAvg: volumeAverage(candles, 20),
    dmi: directionalMovement(candles),
    donchian: donchian(candles),
    roc: roc(closes),
    williams: williamsR(candles),
    mfi: mfi(candles),
  };
}

export type Tone = "up" | "down" | "warn" | "neutral";
export type SignalId = "overbought" | "oversold" | "neutral" | "bullish" | "bearish" | "uptrend" | "downtrend" | "mixed" | "above" | "below" | "aboveBand" | "belowBand" | "insideBands" | "aboveCloud" | "belowCloud" | "inCloud" | "highVolume" | "lowVolume";

export interface Readout {
  /** Label and value pairs; `kind` picks the number format. */
  values: { label: string; value: number | null; kind: "price" | "plain" | "percent" | "volume" }[];
  signal?: { id: SignalId; tone: Tone };
}

export interface Readouts {
  rsi: Readout;
  macd: Readout;
  ema: Readout;
  sma: Readout;
  bb: Readout;
  vwap: Readout;
  atr: Readout;
  stoch: Readout;
  ichimoku: Readout;
  volume: Readout;
  adx: Readout;
  donchian: Readout;
  roc: Readout;
  williams: Readout;
  mfi: Readout;
}

const side = (price: number, level: number | null): Readout["signal"] => (level === null ? undefined : price >= level ? { id: "above", tone: "up" } : { id: "below", tone: "down" });
const oscillator = (value: number | null, low: number, high: number): Readout["signal"] =>
  value === null ? undefined : value >= high ? { id: "overbought", tone: "warn" } : value <= low ? { id: "oversold", tone: "warn" } : { id: "neutral", tone: "neutral" };

/** The latest value of each indicator and what it says about the last close. */
export function readouts(candles: Candle[], a: Analysis): Readouts | null {
  const last = candles.at(-1);
  if (!last) return null;
  const i = candles.length - 1;
  const price = last.close;

  const rsiValue = a.rsi[i];
  const hist = a.macd.histogram[i];
  const emas = [a.ema12[i], a.ema26[i], a.ema20[i], a.ema50[i], a.ema200[i]];
  const defined = emas.filter((v): v is number => v !== null);
  const upper = a.bb.upper[i];
  const lower = a.bb.lower[i];
  const k = a.stoch.k[i];
  const cloudA = a.ichimoku.spanA[i];
  const cloudB = a.ichimoku.spanB[i];
  const atrValue = a.atr[i];
  const average = a.volumeAvg[i];
  const ratio = last.volume !== undefined && average ? last.volume / average : null;

  return {
    rsi: { values: [{ label: "RSI 14", value: rsiValue, kind: "plain" }], signal: rsiValue === null ? undefined : rsiValue >= 70 ? { id: "overbought", tone: "warn" } : rsiValue <= 30 ? { id: "oversold", tone: "warn" } : { id: "neutral", tone: "neutral" } },
    macd: {
      values: [
        { label: "MACD", value: a.macd.macd[i], kind: "price" },
        { label: "Signal", value: a.macd.signal[i], kind: "price" },
        { label: "Hist", value: hist, kind: "price" },
      ],
      signal: hist === null ? undefined : hist >= 0 ? { id: "bullish", tone: "up" } : { id: "bearish", tone: "down" },
    },
    ema: {
      values: [
        { label: "EMA 12", value: emas[0], kind: "price" },
        { label: "EMA 26", value: emas[1], kind: "price" },
        { label: "EMA 20", value: emas[2], kind: "price" },
        { label: "EMA 50", value: emas[3], kind: "price" },
        { label: "EMA 200", value: emas[4], kind: "price" },
      ],
      signal: defined.length === 0 ? undefined : defined.every((v) => price > v) ? { id: "uptrend", tone: "up" } : defined.every((v) => price < v) ? { id: "downtrend", tone: "down" } : { id: "mixed", tone: "neutral" },
    },
    sma: {
      values: [
        { label: "SMA 20", value: a.sma20[i], kind: "price" },
        { label: "SMA 50", value: a.sma50[i], kind: "price" },
        { label: "SMA 200", value: a.sma200[i], kind: "price" },
      ],
      signal: side(price, a.sma50[i]),
    },
    bb: {
      values: [
        { label: "Upper", value: upper, kind: "price" },
        { label: "Mid", value: a.bb.middle[i], kind: "price" },
        { label: "Lower", value: lower, kind: "price" },
      ],
      signal: upper === null || lower === null ? undefined : price > upper ? { id: "aboveBand", tone: "warn" } : price < lower ? { id: "belowBand", tone: "warn" } : { id: "insideBands", tone: "neutral" },
    },
    vwap: { values: [{ label: "VWAP", value: a.vwap[i], kind: "price" }], signal: side(price, a.vwap[i]) },
    atr: {
      values: [
        { label: "ATR 14", value: atrValue, kind: "price" },
        { label: "% ", value: atrValue === null ? null : (atrValue / price) * 100, kind: "percent" },
      ],
    },
    stoch: {
      values: [
        { label: "%K", value: k, kind: "plain" },
        { label: "%D", value: a.stoch.d[i], kind: "plain" },
      ],
      signal: k === null ? undefined : k >= 80 ? { id: "overbought", tone: "warn" } : k <= 20 ? { id: "oversold", tone: "warn" } : { id: "neutral", tone: "neutral" },
    },
    ichimoku: {
      values: [
        { label: "Tenkan", value: a.ichimoku.tenkan[i], kind: "price" },
        { label: "Kijun", value: a.ichimoku.kijun[i], kind: "price" },
        { label: "Span A", value: cloudA, kind: "price" },
        { label: "Span B", value: cloudB, kind: "price" },
      ],
      signal: cloudA === null || cloudB === null ? undefined : price > Math.max(cloudA, cloudB) ? { id: "aboveCloud", tone: "up" } : price < Math.min(cloudA, cloudB) ? { id: "belowCloud", tone: "down" } : { id: "inCloud", tone: "neutral" },
    },
    volume: {
      values: [
        { label: "Vol", value: last.volume ?? null, kind: "volume" },
        { label: "Ø 20", value: average, kind: "volume" },
      ],
      signal: ratio === null ? undefined : ratio >= 1.5 ? { id: "highVolume", tone: "warn" } : ratio <= 0.5 ? { id: "lowVolume", tone: "neutral" } : { id: "neutral", tone: "neutral" },
    },
    adx: {
      values: [
        { label: "ADX 14", value: a.dmi.adx[i], kind: "plain" },
        { label: "+DI", value: a.dmi.plus[i], kind: "plain" },
        { label: "−DI", value: a.dmi.minus[i], kind: "plain" },
      ],
    },
    donchian: {
      values: [
        { label: "↑", value: a.donchian.upper[i], kind: "price" },
        { label: "—", value: a.donchian.middle[i], kind: "price" },
        { label: "↓", value: a.donchian.lower[i], kind: "price" },
      ],
    },
    roc: { values: [{ label: "ROC 12", value: a.roc[i], kind: "percent" }] },
    williams: { values: [{ label: "%R 14", value: a.williams[i], kind: "plain" }], signal: oscillator(a.williams[i], -80, -20) },
    mfi: { values: [{ label: "MFI 14", value: a.mfi[i], kind: "plain" }], signal: oscillator(a.mfi[i], 20, 80) },
  };
}
