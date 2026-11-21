import { describe, expect, it } from "vitest";
import { csvField, detectDelimiter, parseCsv, toCsv } from "./csv";

describe("csvField", () => {
  it("leaves plain text and numbers bare", () => {
    expect(csvField("AAPL")).toBe("AAPL");
    expect(csvField(12.5)).toBe("12.5");
    expect(csvField(-3)).toBe("-3");
  });

  it("quotes commas, quotes, line breaks and outer spaces, doubling quotes", () => {
    expect(csvField("Berkshire, Inc.")).toBe('"Berkshire, Inc."');
    expect(csvField('The "Big" One')).toBe('"The ""Big"" One"');
    expect(csvField("two\nlines")).toBe('"two\nlines"');
    expect(csvField("cr\r\nlf")).toBe('"cr\r\nlf"');
    expect(csvField(" padded ")).toBe('" padded "');
  });

  it("writes missing and non-finite values as empty fields", () => {
    expect(csvField(null)).toBe("");
    expect(csvField(undefined)).toBe("");
    expect(csvField(Number.NaN)).toBe("");
    expect(csvField(Infinity)).toBe("");
  });

  it("defuses text a spreadsheet would run as a formula, but not negative numbers", () => {
    expect(csvField("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvField("@cmd")).toBe("'@cmd");
    expect(csvField('=HYPERLINK("x","y")')).toBe('"\'=HYPERLINK(""x"",""y"")"');
    expect(csvField(-1.5)).toBe("-1.5");
  });
});

describe("toCsv", () => {
  it("joins records with CRLF and ends with one", () => {
    expect(toCsv([["a", "b"], [1, null]])).toBe("a,b\r\n1,\r\n");
  });

  it("keeps Czech text as it is", () => {
    expect(toCsv([["Zlato", "Stříbro, unce"]])).toBe('Zlato,"Stříbro, unce"\r\n');
  });
});

describe("parseCsv", () => {
  it("reads quoted delimiters, doubled quotes, line breaks and CRLF, skipping blank lines", () => {
    expect(parseCsv('\ufeffa,"b, c","say ""hi"""\r\n\r\n1,"two\nlines",3\n')).toEqual([["a", "b, c", 'say "hi"'], ["1", "two\nlines", "3"]]);
  });

  it("round-trips toCsv", () => {
    const rows = [["Name", "Note"], ["Berkshire, Inc.", 'a "b"']];
    expect(parseCsv(toCsv(rows))).toEqual(rows);
  });

  it("detects semicolons and tabs from the first line", () => {
    expect(detectDelimiter('Datum;Částka;"Popis; detail"\n1;2;3')).toBe(";");
    expect(detectDelimiter("a\tb\tc")).toBe("\t");
    expect(parseCsv("Datum;Částka\n1.11.2026;-1 234,50")).toEqual([["Datum", "Částka"], ["1.11.2026", "-1 234,50"]]);
  });
});
