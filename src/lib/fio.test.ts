import { describe, expect, it } from "vitest";
import recorded from "./fixtures/fio-statement.json";
import { fioUrl, parseFioStatement, validFioToken } from "./fio";

describe("parseFioStatement", () => {
  const statement = parseFioStatement(recorded)!;

  it("reads the account and its closing balance", () => {
    expect(statement.account).toEqual({ number: "2400123456/2010", iban: "CZ6520100000002400123456", currency: "CZK", balance: 112362.5, balanceOn: "2026-11-24" });
  });

  it("reads movements with the bank id, counterparty and message", () => {
    expect(statement.transactions).toHaveLength(12);
    expect(statement.transactions[0]).toEqual({ date: "2026-09-01", amount: 42000, description: "Studio Nord s.r.o. · Faktura 2026-031", bankRef: "fio:26001" });
    expect(statement.transactions[1]).toEqual({ date: "2026-09-05", amount: -249, description: "Nákup: SPOTIFY P1234, Stockholm", bankRef: "fio:26002" });
  });

  it("skips broken rows and rejects what is not a statement", () => {
    const broken = { accountStatement: { ...recorded.accountStatement, transactionList: { transaction: [{ column0: { value: "x" } }, { column22: { value: 1 }, column0: { value: "2026-11-01+0100" }, column1: { value: 0 } }] } } };
    expect(parseFioStatement(broken)?.transactions).toEqual([]);
    expect(parseFioStatement({ accountStatement: { ...recorded.accountStatement, transactionList: { transaction: null } } })?.transactions).toEqual([]);
    expect(parseFioStatement({})).toBeUndefined();
    expect(parseFioStatement(null)).toBeUndefined();
    expect(parseFioStatement({ accountStatement: { info: { closingBalance: "1" } } })).toBeUndefined();
  });

  it("keeps the bank's structured variable symbol, not the memo", () => {
    const row = { ...recorded.accountStatement.transactionList.transaction[0], column5: { value: "0002026031" } };
    const statement = parseFioStatement({ accountStatement: { ...recorded.accountStatement, transactionList: { transaction: [row] } } });
    expect(statement?.transactions[0]?.bankVariableSymbol).toBe("2026031");
  });
});

describe("validFioToken", () => {
  it("only lets letters and digits into the URL", () => {
    expect(validFioToken("a".repeat(64))).toBe(true);
    expect(validFioToken("abc/../x")).toBe(false);
    expect(validFioToken("short")).toBe(false);
    expect(fioUrl("T".repeat(64), "2026-09-01", "2026-11-24")).toBe(`https://fioapi.fio.cz/v1/rest/periods/${"T".repeat(64)}/2026-09-01/2026-11-24/transactions.json`);
  });
});
