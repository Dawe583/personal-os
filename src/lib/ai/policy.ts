import { create } from "zustand";
import type { VoiceKind } from "../voice";

/** Data areas an AI feature can touch. Privacy is set per area in Settings → AI. */
export const AI_AREAS = ["health", "journal", "finance", "records", "jobs", "notes"] as const;
export type AiArea = (typeof AI_AREAS)[number];

export const AI_PROVIDER_IDS = ["rules", "webgpu", "lan", "cloud"] as const;
export type AiProviderId = (typeof AI_PROVIDER_IDS)[number];
/** Providers that run a model; "rules" is the on-device template provider and always allowed. */
export const AI_MODEL_PROVIDERS = ["webgpu", "lan", "cloud"] as const;
export type AiModelProviderId = (typeof AI_MODEL_PROVIDERS)[number];

export type AiTask = VoiceKind | "weekly_review" | "project_plan" | "tax_explain";

/** Every AI call site names its data area; a unit test enumerates this map so a new task cannot skip the policy. */
export const TASK_AREA: Record<AiTask, AiArea> = {
  inquiry_reply: "jobs",
  quote_followup: "jobs",
  invoice_reminder: "jobs",
  weekly_report: "jobs",
  handover: "jobs",
  weekly_review: "journal",
  project_plan: "notes",
  tax_explain: "finance",
};

export type AiAvailability = { ok: true; model: string } | { ok: false; reason: "unsupported" | "not_configured" | "unreachable" | "offline" };

export interface AiLanConfig {
  /** OpenAI-compatible base URL, e.g. http://localhost:11434/v1 or http://192.168.1.20:1234/v1 */
  baseUrl: string;
  model: string;
}

/** Provider and privacy settings are per-device (a LAN address belongs to one device): localStorage, not backups or sync. */
export interface AiSettings {
  lan: AiLanConfig;
  /** Experimental in-browser model switch; the provider ships until measured on a real device. */
  webgpuEnabled: boolean;
  /** aiExamples may hold client text, so backups include them only with this opt-in. */
  backupExamples: boolean;
  /** Model providers each area may use. "rules" is on-device and always allowed; never defaults to cloud. */
  areas: Record<AiArea, AiModelProviderId[]>;
}

export const AI_SETTINGS_KEY = "personal-os:ai:v1";
const LOCAL_ONLY: AiModelProviderId[] = ["webgpu", "lan"];

export function defaultAiSettings(): AiSettings {
  return {
    lan: { baseUrl: "", model: "" },
    webgpuEnabled: false,
    backupExamples: false,
    areas: Object.fromEntries(AI_AREAS.map((a) => [a, [...LOCAL_ONLY]])) as Record<AiArea, AiModelProviderId[]>,
  };
}

export function validLanUrl(value: string): boolean {
  if (!value.trim()) return false;
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function sanitizeAiSettings(value: unknown): AiSettings {
  const base = defaultAiSettings();
  if (!value || typeof value !== "object") return base;
  const v = value as Record<string, unknown>;
  const lan = v.lan && typeof v.lan === "object" ? v.lan as Record<string, unknown> : {};
  const baseUrl = typeof lan.baseUrl === "string" ? lan.baseUrl.slice(0, 300) : "";
  const model = typeof lan.model === "string" ? lan.model.slice(0, 200) : "";
  const areas = { ...base.areas };
  if (v.areas && typeof v.areas === "object") {
    for (const area of AI_AREAS) {
      const raw = (v.areas as Record<string, unknown>)[area];
      if (Array.isArray(raw)) areas[area] = raw.filter((p): p is AiModelProviderId => (AI_MODEL_PROVIDERS as readonly string[]).includes(p as string));
    }
  }
  return {
    lan: { baseUrl, model },
    webgpuEnabled: v.webgpuEnabled === true,
    backupExamples: v.backupExamples === true,
    areas,
  };
}

export function readAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_KEY);
    return sanitizeAiSettings(raw ? JSON.parse(raw) : undefined);
  } catch {
    return defaultAiSettings();
  }
}

export const useAiSettings = create<AiSettings>(() => defaultAiSettings());

export function refreshAiSettings(): void {
  useAiSettings.setState(readAiSettings(), true);
}

export function saveAiSettings(patch: Partial<AiSettings>): void {
  const next = sanitizeAiSettings({ ...readAiSettings(), ...patch });
  try {
    localStorage.setItem(AI_SETTINGS_KEY, JSON.stringify(next));
  } catch { /* private mode */ }
  useAiSettings.setState(next, true);
}

/** Which providers an area may use: the chosen model providers plus the always-local rules provider. */
export function allowedProviders(area: AiArea, settings: AiSettings): AiProviderId[] {
  return [...settings.areas[area].filter((p) => (AI_MODEL_PROVIDERS as readonly string[]).includes(p)), "rules"];
}

/** Preference order inside an area's allowed list: local models first, cloud last. */
const PREFERENCE: AiProviderId[] = ["webgpu", "lan", "cloud"];

/**
 * The only gate: picks the best provider the area allows that is currently available.
 * Falls back to "rules" (always available); "blocked" when no provider at all qualifies.
 */
export function chooseProvider(area: AiArea, settings: AiSettings, availability: Record<AiProviderId, AiAvailability>): AiProviderId | "blocked" {
  const allowed = new Set(allowedProviders(area, settings));
  for (const id of PREFERENCE) {
    if (allowed.has(id) && availability[id]?.ok) return id;
  }
  return allowed.has("rules") ? "rules" : "blocked";
}

/** For tasks that need a real model (compare reruns): the chosen model provider or "blocked" with a reason. */
export function chooseModelProvider(area: AiArea, settings: AiSettings, availability: Record<AiProviderId, AiAvailability>): AiModelProviderId | "blocked" {
  const allowed = new Set(allowedProviders(area, settings));
  for (const id of PREFERENCE) {
    if (allowed.has(id) && availability[id]?.ok) return id as AiModelProviderId;
  }
  return "blocked";
}
