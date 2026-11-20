import { describe, expect, it } from "vitest";
import { csvField, toCsv } from "./csv";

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
