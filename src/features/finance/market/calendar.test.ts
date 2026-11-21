import { describe, expect, it, vi } from "vitest";
import { createCache } from "./cache";
import { CALENDAR_BUDGET_MS, cleanText, companySymbols, getCalendar, parseDividends, releaseInstant, parseEarnings, parseEconomic, usDate } from "./calendar";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const earningsBody = (announcement: string, reportText = "") => ({ data: { announcement, reportText } });
const dividendsBody = { data: { exDividendDate: "12/01/2026", dividendPaymentDate: "12/10/2026", dividends: { rows: [{ exOrEffDate: "12/01/2026", amount: "$0.27", currency: "USD" }] } } };
const economicBody = { data: { rows: [
  { gmt: "08:30", country: "United States", eventName: "Initial Jobless Claims", actual: "&nbsp;", consensus: "220K", previous: "&nbsp;215K" },
  { gmt: "04:00", country: "Euro Zone", eventName: "HCOB Eurozone Composite PMI", actual: "&nbsp;", consensus: " ", previous: "51.7" },
  { gmt: "16:45", country: "New Zealand", eventName: "Retail Sales", actual: "", consensus: "", previous: "-0.5%" },
] } };

describe("calendar parsing", () => {
  it("cleans feed text and dates", () => {
    expect(cleanText("&nbsp;")).toBeUndefined();
    expect(cleanText(" S&amp;P  Global ")).toBe("S&P Global");
    expect(usDate("11/12/2026")).toBe("2026-11-12");
    expect(usDate("N/A")).toBeUndefined();
  });

  it("reads release times as UTC-5 on the day before the one asked for", () => {
    // Fed decision, Sep 16 2026 at 14:00 EDT; jobless claims, Thu Nov 19 2026 at 08:30 EST.
    expect(releaseInstant("2026-09-17", "13:00")).toBe("2026-09-16T18:00:00.000Z");
    expect(releaseInstant("2026-11-20", "08:30")).toBe("2026-11-19T13:30:00.000Z");
    expect(releaseInstant("2026-12-01", "21:00")).toBe("2026-12-01T02:00:00.000Z");
    expect(releaseInstant("2026-07-01", "All Day")).toBeUndefined();
  });

  it("reads an announced earnings date with its timing and consensus", () => {
    const body = earningsBody("Earnings announcement* for RY: Dec 03, 2026", "RY is expected* to report earnings on 12/03/2026 before market open. the consensus EPS forecast for the quarter is $2.93.");
    expect(parseEarnings(body, "RY")).toEqual({ id: "earnings:RY:2026-12-03", kind: "earnings", date: "2026-12-03", symbol: "RY", timing: "beforeOpen", amount: "$2.93" });
    expect(parseEarnings(earningsBody("Earnings announcement* for AAPL: "), "AAPL")).toBeNull();
    expect(parseEarnings(null, "AAPL")).toBeNull();
  });

  it("reads the ex-dividend and payment dates with the cash amount", () => {
    expect(parseDividends(dividendsBody, "AAPL")).toEqual([
      { id: "exDividend:AAPL:2026-12-01", kind: "exDividend", date: "2026-12-01", symbol: "AAPL", amount: "$0.27" },
      { id: "dividendPayment:AAPL:2026-12-10", kind: "dividendPayment", date: "2026-12-10", symbol: "AAPL", amount: "$0.27" },
    ]);
    expect(parseDividends({ data: null }, "TSLA")).toEqual([]);
  });

  it("lists both amounts when two distributions share a date", () => {
    const body = { data: { exDividendDate: "12/15/2026", dividendPaymentDate: "12/20/2026", dividends: { rows: [
      { exOrEffDate: "12/15/2026", amount: "$0.80", paymentDate: "12/20/2026" },
      { exOrEffDate: "12/15/2026", amount: "$1.20", paymentDate: "12/20/2026" },
    ] } } };
    expect(parseDividends(body, "XLK").map((e) => e.amount)).toEqual(["$0.80 + $1.20", "$0.80 + $1.20"]);
  });

  it("gives the headline payment only the amounts that have no payment date of their own", () => {
    const body = { data: { exDividendDate: "12/15/2026", dividendPaymentDate: "12/20/2026", dividends: { rows: [
      { exOrEffDate: "12/15/2026", amount: "$0.80" },
      { exOrEffDate: "12/15/2026", amount: "$1.20", paymentDate: "12/28/2026" },
    ] } } };
    expect(parseDividends(body, "XLK").map((e) => [e.id, e.amount])).toEqual([
      ["exDividend:XLK:2026-12-15", "$0.80 + $1.20"],
      ["dividendPayment:XLK:2026-12-20", "$0.80"],
      ["dividendPayment:XLK:2026-12-28", "$1.20"],
    ]);
  });

  it("reads an announced dividend from the rows while the headline still shows the last one", () => {
    const body = { data: { exDividendDate: "09/10/2026", dividendPaymentDate: "10/01/2026", dividends: { rows: [
      { exOrEffDate: "12/02/2026", amount: "$0.25", paymentDate: "12/23/2026" },
      { exOrEffDate: "09/10/2026", amount: "$0.25", paymentDate: "10/01/2026" },
    ] } } };
    expect(parseDividends(body, "NVDA").map((e) => e.id)).toEqual([
      "exDividend:NVDA:2026-09-10", "dividendPayment:NVDA:2026-10-01", "exDividend:NVDA:2026-12-02", "dividendPayment:NVDA:2026-12-23",
    ]);
  });

  it("keeps only U.S. and euro area releases", () => {
    const events = parseEconomic(economicBody, "2026-11-25");
    expect(events.map((e) => e.title)).toEqual(["Initial Jobless Claims", "HCOB Eurozone Composite PMI"]);
    expect(events[0]).toMatchObject({ date: "2026-11-24", at: "2026-11-24T13:30:00.000Z", consensus: "220K", previous: "215K" });
    expect(events[0].actual).toBeUndefined();
    expect(events[1].consensus).toBeUndefined();
  });

  it("asks only about tickers that have company events", () => {
    expect(companySymbols(["AAPL", "SPX", "BTCUSD", "XAUUSD", "DXY", "GLD", "XLK"])).toEqual(["AAPL", "GLD", "XLK"]);
  });
});

describe("getCalendar", () => {
  const NOW = Date.parse("2026-11-24T15:00:00Z");
  const deps = (respond: (url: string) => Response) => {
    const calls: string[] = [];
    return { calls, deps: { now: () => NOW, cache: createCache(() => NOW), fetch: (async (input: RequestInfo | URL) => { calls.push(String(input)); return respond(String(input)); }) as typeof fetch } };
  };

  it("merges company and economic events from today on, sorted, and reports failures per source", async () => {
    const { calls, deps: d } = deps((url) => {
      if (url.includes("/analyst/MSFT/")) return new Response("down", { status: 500 });
      if (url.includes("/analyst/")) return json(earningsBody("Earnings announcement* for AAPL: Jan 29, 2027", "after market close"));
      if (url.includes("/dividends")) return json(url.includes("MSFT") ? { data: null } : { data: { ...dividendsBody.data, exDividendDate: "11/12/2026" } });
      return json(url.endsWith("2026-11-25") ? economicBody : { data: { rows: [] } });
    });
    const res = await getCalendar(["AAPL", "MSFT", "SPX"], d);
    expect(calls.filter((u) => u.includes("economicevents")).map((u) => u.slice(-10))).toEqual(["2026-11-25", "2026-11-26", "2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30", "2026-12-01"]);
    expect(calls.some((u) => u.includes("SPX"))).toBe(false);
    expect(res.events.map((e) => e.id)).toEqual([
      "economic:2026-11-25:1",
      "economic:2026-11-25:0",
      "exDividend:AAPL:2026-12-01",
      "dividendPayment:AAPL:2026-12-10",
      "earnings:AAPL:2027-01-29",
    ]);
    expect(res.errors).toEqual([{ id: "earnings:MSFT", code: "upstream", message: "Nasdaq earnings date: HTTP 500" }]);
  });

  it("keeps a ticker's dividends when its earnings lookup fails", async () => {
    const { deps: d } = deps((url) => (url.includes("/analyst/") ? new Response("down", { status: 500 }) : url.includes("/dividends") ? json(dividendsBody) : json({ data: { rows: [] } })));
    const res = await getCalendar(["AAPL"], d);
    expect(res.events.map((e) => e.kind)).toEqual(["exDividend", "dividendPayment"]);
    expect(res.errors.map((e) => e.id)).toEqual(["earnings:AAPL"]);
  });

  it("asks for fund dividends as an ETF, and falls back when a holding turns out to be one", async () => {
    const { calls, deps: d } = deps((url) => (url.includes("assetclass=etf") ? json(dividendsBody) : json({ data: null, status: { rCode: 400 } })));
    const res = await getCalendar(["XLK", "VWCE"], d);
    const dividendCalls = calls.filter((u) => u.includes("/dividends"));
    expect(dividendCalls.filter((u) => u.includes("/XLK/"))).toEqual([expect.stringContaining("assetclass=etf")]);
    expect(dividendCalls.filter((u) => u.includes("/VWCE/")).map((u) => u.split("=").pop())).toEqual(["stocks", "etf"]);
    expect(res.events.filter((e) => e.symbol === "VWCE")).toHaveLength(2);
  });

  it("asks about seven distinct days across the end of daylight saving", async () => {
    const calls: string[] = [];
    const at = Date.parse("2026-10-29T04:30:00Z");
    await getCalendar([], { now: () => at, cache: createCache(() => at), fetch: (async (input: RequestInfo | URL) => { calls.push(String(input)); return json({ data: { rows: [] } }); }) as typeof fetch });
    expect(new Set(calls.map((u) => u.slice(-10))).size).toBe(7);
  });

  it("returns what Nasdaq answered when another lookup outlasts the time budget", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      const { deps: d } = deps((url) => (url.includes("/analyst/AAPL/") ? (new Promise<Response>(() => {}) as unknown as Response) : url.includes("/dividends") ? json(dividendsBody) : json(url.endsWith("2026-11-25") ? economicBody : { data: { rows: [] } })));
      const pending = getCalendar(["AAPL"], d);
      await vi.advanceTimersByTimeAsync(CALENDAR_BUDGET_MS);
      const res = await pending;
      expect(res.events.map((e) => e.kind).sort()).toEqual(["dividendPayment", "economic", "economic", "exDividend"]);
      // The hung lookup holds only its own slot, so the ticker's dividends are still fetched.
      expect(res.errors.map((e) => [e.id, e.code])).toEqual([["earnings:AAPL", "timeout"]]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("asks Nasdaq as a browser would, since it stalls other clients", async () => {
    const agents: string[] = [];
    const fetchSpy = (async (_: RequestInfo | URL, init?: RequestInit) => { agents.push(String((init?.headers as Record<string, string>)["user-agent"])); return json({ data: { rows: [] } }); }) as typeof fetch;
    await getCalendar([], { now: () => NOW, cache: createCache(() => NOW), fetch: fetchSpy });
    expect(agents.every((ua) => ua.includes("Chrome/"))).toBe(true);
  });
});
