import { afterEach, describe, expect, it, vi } from "vitest";
import { askModel, askTaxExplain } from "./assistant-client";
import { TAX_EXPLAIN_TEXT_LIMIT, type TaxExplainPayload } from "./taxes/explain";
import type { ChatMessage } from "./types";

const chat: ChatMessage[] = [{ id: "m", role: "user", content: "Question", source: "model", createdAt: "" }];
afterEach(() => vi.unstubAllGlobals());

describe("cloud note context payload", () => {
  it("sends only supplied notes, strips other fields and enforces note limits", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ reply: "Answer" }));
    vi.stubGlobal("fetch", fetchMock);
    const selected = { title: "a".repeat(201), body: "b".repeat(6001), id: "not transmitted", tags: ["private"] };
    await askModel(chat, "en", "token", new AbortController().signal, Array.from({ length: 6 }, () => selected));
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload.notes).toEqual(Array.from({ length: 5 }, () => ({ title: "a".repeat(200), body: "b".repeat(6000) })));
    expect(payload.messages).toEqual([{ role: "user", content: "Question" }]);
  });

  it("omits notes for an empty selection and excludes local chat", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ reply: "Answer" }));
    vi.stubGlobal("fetch", fetchMock);
    await askModel([...chat, { ...chat[0], source: "local", content: "Private local text" }], "cs", "token", new AbortController().signal);
    const payload = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(payload).toEqual({ locale: "cs", messages: [{ role: "user", content: "Question" }] });
  });
});

const taxPayload: TaxExplainPayload = {
  year: 2026, regime: "flat_expenses", locale: "cs", incomeMinor: 120_000_000, expensesMinor: 48_000_000,
  lines: [{ key: "tax.income", amountMinor: 1_800_000 }],
  totals: [{ regime: "flat_expenses", totalMinor: 9_000_000, eligible: true }],
  obligations: [{ kind: "return", date: "2027-05-03" }],
};

describe("cloud tax explanation", () => {
  it("sends exactly the figures payload and returns the explanation text", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ explanation: "Flat-rate expenses keep the base lower." }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(askTaxExplain(taxPayload, "token", new AbortController().signal)).resolves.toBe("Flat-rate expenses keep the base lower.");
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ mode: "tax_explain", ...taxPayload });
  });

  it("rejects an empty, oversized or refused explanation like the other cloud modes", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const reply of [Response.json({ explanation: " " }), Response.json({ explanation: "x".repeat(TAX_EXPLAIN_TEXT_LIMIT + 1) })]) {
      fetchMock.mockResolvedValueOnce(reply);
      await expect(askTaxExplain(taxPayload, "token", new AbortController().signal)).rejects.toThrow("failed");
    }
    fetchMock.mockResolvedValueOnce(Response.json({ error: "limit" }, { status: 429 }));
    await expect(askTaxExplain(taxPayload, "token", new AbortController().signal)).rejects.toThrow("limit");
  });
});
