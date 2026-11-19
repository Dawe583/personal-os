import { describe, expect, it } from "vitest";
import { translate } from "./i18n";
import { cs } from "./locales/cs";
import { en, type MessageKey } from "./locales/en";

describe("translations", () => {
  it("provides a non-empty translation in both languages for every UI key", () => {
    expect(Object.keys(cs).sort()).toEqual(Object.keys(en).sort());
    for (const key of Object.keys(en) as MessageKey[]) {
      expect(translate("en", key).trim()).not.toBe("");
      expect(translate("cs", key).trim()).not.toBe("");
    }
  });

  it("localizes finance labels and dialog dismissal", () => {
    expect(translate("cs", "finance.asset.XAUUSD")).toBe("Zlato");
    expect(translate("cs", "finance.asset.XAGUSD")).toBe("Stříbro");
    expect(translate("cs", "finance.asset.DXY")).toBe("Index amerického dolaru");
    expect(translate("cs", "finance.indicator.volume")).toBe("Objem");
    expect(translate("cs", "common.close")).toBe("Zavřít");
    expect(translate("en", "common.close")).toBe("Close");
  });
});
