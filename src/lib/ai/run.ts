import { askVoiceDraft, isAssistantConfigured } from "../assistant-client";
import { cloudSamples, styleLint, templateDraft, voiceDraftPrompt, type Draft, type DraftRequest } from "./draft";
import { checkAiProviders, AI_PROVIDERS } from "./providers";
import { chooseModelProvider, readAiSettings, TASK_AREA, type AiSettings } from "./policy";
import { readVoiceCloudToken } from "@/features/voice/cloudToken";

export type ModelDraftError = "blocked" | "noToken" | "unavailable" | "access" | "limit" | "failed";

/**
 * Drafts through the provider the area's policy chooses (LAN > WebGPU > cloud).
 * Cloud keeps its dedicated server-side prompt and token/quota handling.
 * Throws an Error whose message is a ModelDraftError.
 */
export async function modelDraft(request: DraftRequest, signal: AbortSignal): Promise<Draft> {
  const settings = readAiSettings();
  const area = TASK_AREA[request.kind];
  const availability = await checkAiProviders(settings);
  const id = chooseModelProvider(area, settings, availability);
  if (id === "blocked") throw new Error("blocked");
  let text: string;
  if (id === "cloud") {
    const access = readVoiceCloudToken();
    if (!access) throw new Error("noToken");
    const ok = await isAssistantConfigured(AbortSignal.timeout(4000));
    if (!ok) throw new Error("unavailable");
    text = await askVoiceDraft({
      kind: request.kind,
      context: request.context,
      voice: request.voice ? {
        address: request.voice.address,
        length: request.voice.length,
        greeting: request.voice.greeting,
        signOff: request.voice.signOff,
        banned: request.voice.banned,
        samples: cloudSamples(request.voice, request.kind).map((s) => s.text),
      } : undefined,
    }, request.locale, access, signal);
  } else {
    const { system, user } = voiceDraftPrompt(request);
    text = await AI_PROVIDERS[id].complete({ system, user, maxTokens: 2000, locale: request.locale, signal }, settings);
  }
  text = text.trim().slice(0, 8000);
  return { text, provider: id, warnings: request.voice ? styleLint(text, request.voice, request.kind) : [] };
}

/** Runs one saved example's prompt through a model provider (used by Compare). */
export async function rerunExample(input: string, providerId: "lan" | "cloud" | "webgpu", settings: AiSettings, signal: AbortSignal): Promise<string> {
  const split = input.indexOf("\n\n---\n\n");
  const [system, user] = split >= 0 ? [input.slice(0, split), input.slice(split + 6)] : ["Write the requested text.", input];
  const text = await AI_PROVIDERS[providerId].complete({ system, user, maxTokens: 2000, signal }, settings);
  return text.trim().slice(0, 8000);
}

/** What gets stored as an example's `input`: the exact prompt pair. */
export function exampleInput(request: DraftRequest): string {
  const { system, user } = voiceDraftPrompt(request);
  return `${system}\n\n---\n\n${user}`;
}

export { templateDraft };
