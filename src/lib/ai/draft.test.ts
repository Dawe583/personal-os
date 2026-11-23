import { describe, expect, it } from "vitest";
import { cloudSamples, fillTemplate, styleLint, templateDraft } from "./draft";
import { defaultVoiceProfile } from "../voice";

const NOW = "2026-11-23T10:00:00.000Z";
const profile = () => defaultVoiceProfile("cs", NOW);

describe("fillTemplate", () => {
  it("fills known keys and leaves unknown ones", () => {
    expect(fillTemplate("Ahoj {{client}}, k {{title}}", { client: "Tom", title: "Web" })).toBe("Ahoj Tom, k Web");
    expect(fillTemplate("{{missing}}", {})).toBe("{{missing}}");
  });
});

describe("templateDraft", () => {
  it("fills context, greeting and sign-off", () => {
    const p = profile();
    const d = templateDraft({ kind: "invoice_reminder", locale: "cs", context: { number: "2026-01", amount: "10 000 Kč", due: "1. 11.", daysOverdue: "12" }, voice: p });
    expect(d.provider).toBe("template");
    expect(d.text).toContain("Ahoj,");
    expect(d.text).toContain("2026-01");
    expect(d.text).toContain("12 dní");
    expect(d.text).toContain("David");
    expect(d.warnings).toEqual([]);
  });

  it("keeps unfilled placeholders visible and warns", () => {
    const d = templateDraft({ kind: "inquiry_reply", locale: "cs", context: { title: "Web" }, voice: profile() });
    expect(d.text).toContain("{{replyBy}}");
    expect(d.warnings.some((w) => w.code === "template")).toBe(true);
  });
});

describe("styleLint", () => {
  it("flags banned phrases case-insensitively", () => {
    const p = { ...profile(), banned: ["S Pozdravem"] };
    const w = styleLint("Ahoj, díky. S pozdravem David", p, "inquiry_reply");
    expect(w).toEqual([{ code: "banned", detail: "S Pozdravem" }]);
  });

  it("flags wrong tone and length", () => {
    const p = { ...profile(), address: "informal" as const };
    expect(styleLint("Vážený pane, posílám fakturu. Váš David", p, "invoice_reminder").some((w) => w.code === "address")).toBe(true);
    const formal = { ...profile(), address: "formal" as const };
    expect(styleLint("Ahoj, čau! Tady faktura.", formal, "invoice_reminder").some((w) => w.code === "address")).toBe(true);
    const short = { ...profile(), length: "short" as const };
    expect(styleLint("x".repeat(700), short, "inquiry_reply").some((w) => w.code === "length")).toBe(true);
  });
});

describe("cloudSamples", () => {
  it("prefers same-kind samples and caps at five", () => {
    const p = { ...profile(), samples: Array.from({ length: 9 }, (_, i) => ({ id: `s${i}`, kind: (i < 6 ? "general" : "inquiry_reply") as "general" | "inquiry_reply", text: `t${i}`, source: "pasted" as const, createdAt: NOW })) };
    const picked = cloudSamples(p, "inquiry_reply");
    expect(picked).toHaveLength(5);
    expect(picked.every((s) => s.kind === "inquiry_reply" || s.kind === "general")).toBe(true);
    expect(picked[0].kind).toBe("inquiry_reply");
  });
});
