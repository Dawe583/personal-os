import { describe, expect, it } from "vitest";
import { addVoiceSample, defaultVoiceProfile, patchVoice, removeVoiceSample, validVoiceProfile, VOICE_KINDS, MAX_SAMPLES_PER_KIND } from "./voice";

const NOW = "2026-11-23T10:00:00.000Z";

describe("voice profile", () => {
  it("creates a valid default with every template", () => {
    const profile = defaultVoiceProfile("cs", NOW);
    expect(validVoiceProfile(profile)).toBe(true);
    expect(profile.id).toBe("voice");
    for (const kind of VOICE_KINDS) expect(profile.templates[kind].body).toContain("{{greeting}}");
  });

  it("rejects invalid shapes", () => {
    const profile = defaultVoiceProfile("en", NOW);
    expect(validVoiceProfile({ ...profile, id: "other" })).toBe(false);
    expect(validVoiceProfile({ ...profile, address: "dear" })).toBe(false);
    expect(validVoiceProfile({ ...profile, templates: { ...profile.templates, handover: undefined } })).toBe(false);
    expect(validVoiceProfile({ ...profile, samples: [{ id: "x", kind: "general", text: "hi", source: "pasted", createdAt: NOW }, { id: "x", kind: "general", text: "hey", source: "pasted", createdAt: NOW }] })).toBe(false);
  });

  it("patches only valid changes", () => {
    const profile = defaultVoiceProfile("cs", NOW);
    const next = patchVoice(profile, { banned: ["s pozdravem"] }, "2026-11-23T11:00:00.000Z");
    expect(next.banned).toEqual(["s pozdravem"]);
    expect(next.updatedAt).toBe("2026-11-23T11:00:00.000Z");
  });

  it("caps samples per kind and removes by id", () => {
    let profile = defaultVoiceProfile("en", NOW);
    for (let i = 0; i < MAX_SAMPLES_PER_KIND + 3; i++) {
      profile = addVoiceSample(profile, { kind: "inquiry_reply", text: `sample ${i}`, source: "pasted" }, NOW);
    }
    const same = profile.samples.filter((s) => s.kind === "inquiry_reply");
    expect(same).toHaveLength(MAX_SAMPLES_PER_KIND);
    expect(same[0].text).toBe("sample 3");
    profile = removeVoiceSample(profile, same[0].id, NOW);
    expect(profile.samples.filter((s) => s.kind === "inquiry_reply")).toHaveLength(MAX_SAMPLES_PER_KIND - 1);
  });
});
