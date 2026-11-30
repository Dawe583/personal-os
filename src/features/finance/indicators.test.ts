import { describe, expect, it } from "vitest";
import { atr, bollinger, correlation, directionalMovement, donchian, ema, ichimoku, lastValue, macd, maxDrawdown, mfi, returns, riskSummary, roc, rsi, sma, stochastic, trueRange, volatility, vwap, williamsR } from "./indicators";
import type { Candle } from "./market/types";

/** The 14-period RSI worked example from Wilder / StockCharts. */
const RSI_CLOSES = [44.34, 44.09, 44.15, 43.61, 44.33, 44.83, 45.1, 45.42, 45.84, 46.08, 45.89, 46.03, 45.61, 46.28, 46.28, 46.0, 46.03, 46.41, 46.22, 45.64, 46.21];

const bar = (time: number, open: number, high: number, low: number, close: number, volume?: number): Candle => ({ time, open, high, low, close, ...(volume === undefined ? {} : { volume }) });
const BARS: Candle[] = [bar(1, 10, 12, 9, 11, 100), bar(2, 11, 13, 10, 12, 200), bar(3, 12, 14, 11, 13, 300), bar(4, 13, 13.5, 10, 10.5, 400), bar(5, 10.5, 12, 10, 11.5, 100)];
const ramp = (n: number): Candle[] => Array.from({ length: n }, (_, i) => bar(i + 1, i + 1, i + 2, i, i + 1, 10));

describe("additional price and volume indicators", () => {
  it("calculates ROC over the full lag and never divides by zero", () => {
    expect(roc([0, 10, 11, 9, 5.5], 2)).toEqual([null, null, null, -10, -50]);
  });

  it("calculates the trailing Donchian extremes, including the current bar", () => {
    expect(donchian(BARS, 2)).toEqual({
      upper: [null, 13, 14, 14, 13.5],
      middle: [null, 11, 12, 12, 11.75],
      lower: [null, 9, 10, 10, 10],
    });
  });

  it("applies Wilder’s smoothing to directional moves and then to DX", () => {
    const bars = [bar(1, 10, 11, 9, 10), bar(2, 10, 13, 10, 12), bar(3, 12, 12, 8, 9), bar(4, 10, 15, 10, 14)];
    const { adx, plus, minus } = directionalMovement(bars, 2);
    expect(adx.slice(0, 3)).toEqual([null, null, null]);
    expect(adx[3]).toBeCloseTo(30, 8);
    expect(plus[3]).toBeCloseTo((2 / 4.75) * 100, 8);
    expect(minus[3]).toBeCloseTo((0.5 / 4.75) * 100, 8);
    expect(directionalMovement(bars.slice(0, 1), 2).adx).toEqual([null]);
    expect(directionalMovement(bars.map((b) => ({ ...b, high: 10, low: 10, close: 10 })), 2).adx[3]).toBe(0);
  });

  it("expresses Williams %R on a negative 100-to-0 scale", () => {
    const values = williamsR(BARS, 2);
    expect(values.slice(0, 4)).toEqual([null, -25, -25, -87.5]);
    expect(values[4]).toBeCloseTo(-57.142857, 5);
  });

  it("uses volume to weight typical-price moves and resumes after missing-volume windows", () => {
    expect(mfi(BARS, 2)[3]).toBeCloseTo(45.6, 8);
    const missing = BARS.map((b, i) => i === 2 ? { ...b, volume: undefined } : b);
    expect(mfi(missing, 2)).toEqual([null, null, null, null, 0]);
    expect(mfi(ramp(5), 2)).toEqual([null, null, 100, 100, 100]);
  });
});

describe("moving averages", () => {
  it("SMA averages the trailing window and is null during warm-up", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    expect(sma([1, 2], 3)).toEqual([null, null]);
  });

  it("EMA is seeded with the SMA and then weights new values by 2 / (period + 1)", () => {
    expect(ema([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
    const out = ema([2, 4, 6, 8, 12, 14, 16, 18, 20], 5);
    expect(out.slice(0, 4)).toEqual([null, null, null, null]);
    expect(out[4]).toBeCloseTo(6.4, 10);
    expect(out[5]).toBeCloseTo(14 / 3 + 6.4 * (2 / 3), 10);
    expect(ema([1, 2], 3)).toEqual([null, null]);
  });
});

describe("RSI", () => {
  it("matches Wilder's worked example", () => {
    const out = rsi(RSI_CLOSES, 14);
    expect(out.slice(0, 14).every((v) => v === null)).toBe(true);
    expect(out[14]).toBeCloseTo(70.46, 1);
    expect(out[15]).toBeCloseTo(66.25, 1);
    expect(out[16]).toBeCloseTo(66.48, 1);
    expect(out[19]).toBeCloseTo(57.92, 1);
    expect(out[20]).toBeCloseTo(62.88, 1);
  });

  it("is 100 for a series that only rises, 0 for one that only falls and 50 for a flat one", () => {
    expect(lastValue(rsi([1, 2, 3, 4, 5, 6], 3))).toBe(100);
    expect(lastValue(rsi([6, 5, 4, 3, 2, 1], 3))).toBe(0);
    expect(lastValue(rsi([5, 5, 5, 5, 5], 3))).toBe(50);
  });
});

describe("MACD", () => {
  it("is the fast EMA minus the slow EMA, with a signal EMA and a histogram", () => {
    const closes = Array.from({ length: 60 }, (_, i) => 100 + Math.sin(i / 5) * 10 + i * 0.3);
    const out = macd(closes);
    const fast = ema(closes, 12);
    const slow = ema(closes, 26);
    expect(out.macd[24]).toBeNull();
    expect(out.macd[25]).toBeCloseTo((fast[25] as number) - (slow[25] as number), 10);
    expect(out.signal[32]).toBeNull();
    // The first signal value is the plain average of the first nine MACD values.
    const firstNine = out.macd.slice(25, 34) as number[];
    expect(out.signal[33]).toBeCloseTo(firstNine.reduce((a, b) => a + b, 0) / 9, 10);
    expect(out.histogram[40]).toBeCloseTo((out.macd[40] as number) - (out.signal[40] as number), 10);
  });

  it("converges to the slope gap on a straight line", () => {
    // On a line with slope 1 an EMA lags by (period - 1) / 2 bars, so MACD(12, 26) tends to 12.5 - 5.5 = 7.
    const out = macd(
      Array.from({ length: 400 }, (_, i) => i),
      12,
      26,
      9,
    );
    expect(lastValue(out.macd)).toBeCloseTo(7, 6);
    expect(lastValue(out.histogram)).toBeCloseTo(0, 6);
  });
});

describe("Bollinger Bands", () => {
  it("puts the bands two population standard deviations around the SMA", () => {
    const out = bollinger([2, 4, 4, 4, 5, 5, 7, 9], 8, 2);
    expect(out.middle[7]).toBe(5);
    expect(out.upper[7]).toBeCloseTo(9, 10);
    expect(out.lower[7]).toBeCloseTo(1, 10);
    expect(out.upper[6]).toBeNull();
  });
});

describe("VWAP", () => {
  it("accumulates typical price times volume and restarts at each anchor", () => {
    const out = vwap(BARS, (c) => (c.time <= 3 ? "a" : "b"));
    const tp = BARS.map((c) => (c.high + c.low + c.close) / 3);
    expect(out[0]).toBeCloseTo(tp[0], 10);
    expect(out[2]).toBeCloseTo((tp[0] * 100 + tp[1] * 200 + tp[2] * 300) / 600, 10);
    expect(out[3]).toBeCloseTo(tp[3], 10);
    expect(out[4]).toBeCloseTo((tp[3] * 400 + tp[4] * 100) / 500, 10);
  });

  it("is undefined without volume", () => {
    expect(vwap([bar(1, 1, 2, 1, 2), bar(2, 2, 3, 2, 3)], () => "a")).toEqual([null, null]);
  });
});

describe("ATR", () => {
  it("uses the gap to the previous close in the true range", () => {
    expect(trueRange(BARS)).toEqual([3, 3, 3, 3.5, 2]);
  });

  it("applies Wilder's smoothing after the first average", () => {
    const out = atr(BARS, 3);
    expect(out.slice(0, 2)).toEqual([null, null]);
    expect(out[2]).toBe(3);
    expect(out[3]).toBeCloseTo((3 * 2 + 3.5) / 3, 10);
    expect(out[4]).toBeCloseTo((((3 * 2 + 3.5) / 3) * 2 + 2) / 3, 10);
  });
});

describe("Stochastic", () => {
  it("places the close inside the high-low range and smooths %K and %D", () => {
    const out = stochastic(BARS, 3, 1, 2);
    // Bars 1-3: range 9..14, close 13 -> 80. Bars 2-4: range 10..14, close 10.5 -> 12.5. Bars 3-5: range 10..14, close 11.5 -> 37.5.
    expect(out.k).toEqual([null, null, 80, 12.5, 37.5]);
    expect(out.d).toEqual([null, null, null, 46.25, 25]);
  });

  it("stays inside 0..100 and returns 50 for a flat range", () => {
    const flat = Array.from({ length: 5 }, (_, i) => bar(i + 1, 5, 5, 5, 5));
    expect(lastValue(stochastic(flat, 3, 1, 1).k)).toBe(50);
    const out = stochastic(ramp(40));
    const defined = out.k.filter((v): v is number => v !== null);
    expect(defined.length).toBeGreaterThan(0);
    expect(defined.every((v) => v >= 0 && v <= 100)).toBe(true);
  });
});

describe("risk and correlation", () => {
  it("returns the per-bar change of each close against the previous one", () => {
    const out = returns([100, 110, 99, 0, 50]);
    expect(out[0]).toBeNull();
    [0.1, -0.1, -1].forEach((v, i) => expect(out[i + 1]).toBeCloseTo(v, 12));
    expect(out[4]).toBeNull();
  });

  it("volatility is the sample deviation of returns and needs at least two", () => {
    expect(volatility([100])).toBeNull();
    expect(volatility([100, 110])).toBeNull();
    // Returns of +10 % and −10 % have deviation √(0.02).
    expect(volatility([100, 110, 99])).toBeCloseTo(Math.SQRT2 / 10, 10);
  });

  it("maxDrawdown measures the deepest peak-to-trough fall and its bars", () => {
    const { depth, peakIndex, troughIndex } = maxDrawdown([10, 20, 8, 15, 12]);
    expect(depth).toBeCloseTo(-0.6, 10);
    expect(peakIndex).toBe(1);
    expect(troughIndex).toBe(2);
    expect(maxDrawdown([1, 2, 3]).depth).toBe(0);
    expect(maxDrawdown([]).depth).toBe(0);
  });

  it("riskSummary annualizes return and volatility and forms the Sharpe ratio", () => {
    const closes = [100, 101, 102.01, 103.0301, 104.060401];
    const summary = riskSummary(closes, 252);
    expect(summary.periodReturn).toBeCloseTo(0.04060401, 8);
    // Every bar gains exactly 1 %: zero dispersion means no volatility and no Sharpe.
    expect(summary.annualizedVolatility).toBe(0);
    expect(summary.sharpe).toBeNull();
    const swing = riskSummary([100, 110, 99, 110, 99], 252);
    // Sample deviation of [0.1, −0.1, 1/9, −0.1] ≈ 0.118765, scaled to a year of daily bars.
    expect(swing.annualizedVolatility).toBeCloseTo(0.118765 * Math.sqrt(252), 4);
    expect(swing.annualizedReturn).toBeCloseTo((0.1 - 0.1 + 1 / 9 - 0.1) / 4 * 252, 8);
    expect(swing.sharpe).toBeCloseTo(swing.annualizedReturn! / swing.annualizedVolatility!, 8);
    expect(swing.drawdown.depth).toBeCloseTo(-0.1, 8);
  });

  it("correlation pairs returns over the shared tail and demands enough of them", () => {
    // Identical series correlate at +1; mirroring each return correlates at −1.
    const waves = [100, 103, 101, 106, 104, 110, 105, 112, 109, 118, 114, 120, 117];
    expect(correlation(waves, waves)).toBeCloseTo(1, 10);
    const rs = returns(waves).filter((v): v is number => v !== null);
    const opposite = rs.reduce<number[]>((acc, r) => [...acc, acc[acc.length - 1] * (1 - r)], [100]);
    expect(correlation(waves, opposite)).toBeCloseTo(-1, 8);
    expect(correlation([1, 2, 3], [1, 2, 3])).toBeNull();
    expect(correlation(waves, waves.slice(-11))).toBeCloseTo(1, 8);
  });
});

describe("Ichimoku", () => {
  it("computes the midpoints and projects the cloud 26 bars ahead", () => {
    const candles = ramp(80);
    const out = ichimoku(candles);
    // On the ramp, bar i has high i + 2 and low i; a window of p bars ending at i spans (i - p + 1) .. (i + 2).
    const mid = (i: number, p: number) => (i - p + 1 + i + 2) / 2;
    expect(out.tenkan[7]).toBeNull();
    expect(out.tenkan[8]).toBe(mid(8, 9));
    expect(out.kijun[25]).toBe(mid(25, 26));
    expect(out.spanA).toHaveLength(80 + 26);
    expect(out.spanA[25 + 26]).toBe((mid(25, 9) + mid(25, 26)) / 2);
    expect(out.spanA[50]).toBeNull();
    expect(out.spanB[51 + 26]).toBe(mid(51, 52));
    expect(out.spanB[76]).toBeNull();
    expect(lastValue(out.spanB)).toBe(mid(79, 52));
    // Chikou is the close shifted 26 bars back, so the last 26 bars have none.
    expect(out.chikou[0]).toBe(candles[26].close);
    expect(out.chikou[53]).toBe(candles[79].close);
    expect(out.chikou[54]).toBeNull();
  });
});
