import { describe, expect, it } from "vitest";
import { AI_AREAS, AI_MODEL_PROVIDERS, AI_PROVIDER_IDS, TASK_AREA, allowedProviders, chooseModelProvider, chooseProvider, sanitizeAiSettings, type AiAvailability, type AiProviderId, type AiSettings } from "./policy";
import { VOICE_KINDS } from "../voice";

const avail = (ok: AiProviderId[]): Record<AiProviderId, AiAvailability> =>
  Object.fromEntries(AI_PROVIDER_IDS.map((id) => [id, ok.includes(id) ? { ok: true as const, model: id } : { ok: false as const, reason: "unreachable" as const }])) as Record<AiProviderId, AiAvailability>;

const settings = (areas: Partial<AiSettings["areas"]>): AiSettings =>
  sanitizeAiSettings({ areas });

describe("ai policy", () => {
  it("defaults to local-only providers for every area", () => {
    const s = sanitizeAiSettings(undefined);
    for (const area of AI_AREAS) {
      expect(s.areas[area]).not.toContain("cloud");
      expect(s.areas[area].length).toBeGreaterThan(0);
    }
    expect(s.backupExamples).toBe(false);
  });

  it("sanitizes settings and keeps cloud only when explicitly chosen", () => {
    const s = sanitizeAiSettings({ areas: { health: ["cloud", "nonsense"], jobs: [] }, lan: { baseUrl: "x", model: "m" }, webgpuEnabled: true, backupExamples: true });
    expect(s.areas.health).toEqual(["cloud"]);
    expect(s.areas.jobs).toEqual([]);
    expect(s.areas.finance.length).toBeGreaterThan(0);
    expect(s.webgpuEnabled).toBe(true);
    expect(s.backupExamples).toBe(true);
  });

  it("always allows the on-device rules provider", () => {
    const s = settings({ finance: [] });
    expect(allowedProviders("finance", s)).toEqual(["rules"]);
  });

  it("chooseProvider prefers local models, falls back to rules", () => {
    const s = settings({ jobs: ["lan", "cloud"] });
    expect(chooseProvider("jobs", s, avail(["cloud"]))).toBe("cloud");
    expect(chooseProvider("jobs", s, avail(["lan", "cloud"]))).toBe("lan");
    expect(chooseProvider("jobs", s, avail([]))).toBe("rules");
    expect(chooseProvider("journal", s, avail(["cloud"]))).toBe("rules");
  });

  it("chooseModelProvider blocks when no model provider is allowed and available", () => {
    const s = settings({ finance: [] });
    expect(chooseModelProvider("finance", s, avail(["lan"]))).toBe("blocked");
    const s2 = settings({ finance: ["lan"] });
    expect(chooseModelProvider("finance", s2, avail(["lan"]))).toBe("lan");
    expect(chooseModelProvider("finance", s2, avail([]))).toBe("blocked");
  });

  it("covers a named area for every AI call site", () => {
    // Every AI call site must name its data area; a new task cannot skip the policy.
    const tasks = [...VOICE_KINDS, "weekly_review", "project_plan", "tax_explain"];
    expect(Object.keys(TASK_AREA).sort()).toEqual(tasks.sort());
    for (const task of tasks) expect(AI_AREAS).toContain(TASK_AREA[task as keyof typeof TASK_AREA]);
  });

  it("knows every registered provider id", () => {
    expect(AI_PROVIDER_IDS).toEqual(["rules", "webgpu", "lan", "cloud"]);
    expect(AI_MODEL_PROVIDERS).not.toContain("rules");
  });
});
