import { describe, expect, it } from "vitest";
import { parseCapture, parseSpotlight } from "./spotlight";

describe("parseSpotlight", () => {
  it("searches everything without a prefix", () => {
    expect(parseSpotlight("  weekly review ")).toEqual({ mode: "search", prefix: null, query: "weekly review" });
    expect(parseSpotlight("")).toEqual({ mode: "search", prefix: null, query: "" });
  });

  it("scopes the query by its leading character", () => {
    expect(parseSpotlight("+ Buy milk")).toEqual({ mode: "task", prefix: "+", query: "Buy milk" });
    expect(parseSpotlight("$btc")).toEqual({ mode: "finance", prefix: "$", query: "btc" });
    expect(parseSpotlight("/ roadmap")).toEqual({ mode: "note", prefix: "/", query: "roadmap" });
    expect(parseSpotlight(">dark")).toEqual({ mode: "command", prefix: ">", query: "dark" });
    expect(parseSpotlight("? what is due today")).toEqual({ mode: "assistant", prefix: "?", query: "what is due today" });
  });

  it("only treats the first character as a prefix", () => {
    expect(parseSpotlight("C++ notes").mode).toBe("search");
    expect(parseSpotlight("+").query).toBe("");
  });
});

describe("parseCapture", () => {
  const today = "2026-11-20";

  it("keeps a plain title untouched", () => {
    expect(parseCapture("Buy milk", today)).toEqual({ title: "Buy milk", priority: 0, due: undefined, tags: [] });
  });

  it("reads priority, tags and a trailing due word", () => {
    expect(parseCapture("Buy hardware wallet !p1 #Personal tomorrow", today)).toEqual({
      title: "Buy hardware wallet",
      priority: 3,
      due: "2026-11-21",
      tags: ["personal"],
    });
    expect(parseCapture("Zavolat mámě !! dnes", today)).toMatchObject({ title: "Zavolat mámě", priority: 2, due: today });
    expect(parseCapture("Úklid zítra", today).due).toBe("2026-11-21");
  });

  it("does not eat a due word that is the whole title", () => {
    expect(parseCapture("tomorrow", today)).toMatchObject({ title: "tomorrow", due: undefined });
  });
});

describe("searchMarkets", () => {
  it("lists every market for an empty query and matches tickers, names and aliases", async () => {
    const { MARKETS, searchMarkets } = await import("./spotlight");
    expect(searchMarkets("")).toHaveLength(MARKETS.length);
    expect(searchMarkets("btc").map((m) => m.symbol)).toEqual(["BTCUSD"]);
    expect(searchMarkets("Gold").map((m) => m.symbol)).toEqual(["XAUUSD"]);
    expect(searchMarkets("zlato").map((m) => m.symbol)).toEqual(["XAUUSD"]);
    expect(searchMarkets("nope")).toEqual([]);
  });

  it("adds the user's own tickers after the built-in ones, without duplicates", async () => {
    const { MARKETS, searchMarkets } = await import("./spotlight");
    const own = [{ symbol: "AAPL", name: "Apple Inc." }, { symbol: "BTCUSD", name: "Bitcoin again" }];
    expect(searchMarkets("", own).map((m) => m.symbol)).toEqual([...MARKETS.map((m) => m.symbol), "AAPL"]);
    expect(searchMarkets("apple", own)).toEqual([{ symbol: "AAPL", name: "Apple Inc." }]);
    expect(searchMarkets("aap", own).map((m) => m.symbol)).toEqual(["AAPL"]);
    expect(searchMarkets("btc", own)).toEqual([{ symbol: "BTCUSD", name: "Bitcoin" }]);
  });
});
