import { expect, it } from "vitest";
import { cleanTodayPins, DEFAULT_INSTRUMENTS } from "./market/instruments";
import { cleanGlanceQuotes, isFreshQuote } from "./quote-cache";

const asOf = "2026-11-21T11:59:00.000Z";
const now = Date.parse("2026-11-21T12:00:00.000Z");

it("keeps at most four unique, available pins", () => {
  expect(cleanTodayPins(["removed", "AAPL", "AAPL", "NVDA", "BTCUSD", "SPX", "DXY"], DEFAULT_INSTRUMENTS)).toEqual(["AAPL", "NVDA", "BTCUSD", "SPX"]);
});

it("does not call a provider fallback, old timestamp or old response fresh", () => {
  const good = { stale: false, ageSeconds: 0, asOf };
  expect(isFreshQuote(good, now)).toBe(true);
  expect(isFreshQuote({ ...good, stale: true }, now)).toBe(false);
  expect(isFreshQuote({ ...good, ageSeconds: 360 }, now)).toBe(false);
  expect(isFreshQuote(good, now + 360_000)).toBe(false);
  expect(isFreshQuote({ ...good, asOf: "invalid" }, now)).toBe(false);
});

it("retains the newest usable price and ignores malformed offline cache entries", () => {
  const good = { id: "AAPL", price: 200, changePct: -2, changeBasis: "previousClose", currency: "USD", asOf, spark: [1, 2] };
  const old = { ...good, price: 190, asOf: "2026-11-20T11:59:00.000Z" };
  expect(cleanGlanceQuotes([null, good, old, { ...good, id: "TSLA", price: "invalid" }])).toEqual({ AAPL: good });
});
