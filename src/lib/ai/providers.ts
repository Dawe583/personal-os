import type { AiAvailability, AiProviderId, AiSettings } from "./policy";
import { AI_PROVIDER_IDS } from "./policy";
import { lanProvider } from "./lan";
import { cloudProvider } from "./cloud";
import { webgpuProvider } from "./webgpu";

export interface AiCompleteInput {
  system: string;
  user: string;
  maxTokens: number;
  locale?: "cs" | "en";
  signal: AbortSignal;
}

export interface AiProvider {
  id: AiProviderId;
  available(settings: AiSettings, signal: AbortSignal): Promise<AiAvailability>;
  complete(input: AiCompleteInput, settings: AiSettings): Promise<string>;
}

/** On-device rules provider: the voice/cashflow templates; always available, data never leaves the device. */
export const rulesProvider: AiProvider = {
  id: "rules",
  available: async () => ({ ok: true, model: "rules" }),
  complete: async () => { throw new Error("rules"); },
};

export const AI_PROVIDERS: Record<AiProviderId, AiProvider> = {
  rules: rulesProvider,
  webgpu: webgpuProvider,
  lan: lanProvider,
  cloud: cloudProvider,
};

/** Probes every provider once; results are shown in Settings and feed the policy. */
export async function checkAiProviders(settings: AiSettings, signal?: AbortSignal): Promise<Record<AiProviderId, AiAvailability>> {
  const entries = await Promise.all(AI_PROVIDER_IDS.map(async (id) => {
    try {
      return [id, await AI_PROVIDERS[id].available(settings, signal ?? AbortSignal.timeout(5000))] as const;
    } catch {
      return [id, { ok: false, reason: "unreachable" } as AiAvailability] as const;
    }
  }));
  return Object.fromEntries(entries) as Record<AiProviderId, AiAvailability>;
}
