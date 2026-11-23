import { describe, expect, it } from "vitest";
import { plural, translate } from "./i18n";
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

  it("renders Czech one/few/many forms for expense and time counts", () => {
    const csForms = (one: MessageKey, few: MessageKey, many: MessageKey): [string, string, string] => [translate("cs", one), translate("cs", few), translate("cs", many)];
    expect([1, 2, 5].map((n) => plural("cs", n, csForms("exp.count.one", "exp.count.few", "exp.count.many")))).toEqual(["výdaj", "výdaje", "výdajů"]);
    expect([1, 2, 5].map((n) => plural("cs", n, csForms("exp.today.uncategorized.one", "exp.today.uncategorized.few", "exp.today.uncategorized.many")))).toEqual(["{n} účtenka bez kategorie", "{n} účtenky bez kategorie", "{n} účtenek bez kategorie"]);
    expect(plural("cs", 2, csForms("exp.today.reimbursable.one", "exp.today.reimbursable.few", "exp.today.reimbursable.many"))).toBe("{n} výdaje zaplacené osobně k proplacení");
    expect(plural("cs", 5, csForms("time.focus.hint.one", "time.focus.hint.few", "time.focus.hint.many"))).toBe("Dnes {n} focus bloků ({hours})");
    expect(plural("cs", 1, csForms("time.sheets.unpriced.one", "time.sheets.unpriced.few", "time.sheets.unpriced.many"))).toBe("{n} záznam bez sazby");
    expect(plural("en", 2, ["expense", "expenses", "expenses"])).toBe("expenses");
  });
});
