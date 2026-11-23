import type { AiProvider, AiCompleteInput } from "./providers";
import { isAssistantConfigured } from "../assistant-client";
import { readVoiceCloudToken } from "@/features/voice/cloudToken";

/**
 * The existing /api/assistant with its access token, quota and caps.
 * Reached only for areas the user allowed; the token stays on this device.
 */
export const cloudProvider: AiProvider = {
  id: "cloud",
  available: async (_settings, signal: AbortSignal) => {
    if (typeof navigator !== "undefined" && !navigator.onLine) return { ok: false, reason: "offline" };
    if (!readVoiceCloudToken()) return { ok: false, reason: "not_configured" };
    const ok = await isAssistantConfigured(signal);
    return ok ? { ok: true, model: "cloud" } : { ok: false, reason: "unreachable" };
  },
  complete: async (input: AiCompleteInput) => {
    const access = readVoiceCloudToken();
    if (!access) throw new Error("access");
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${access}` },
      body: JSON.stringify({
        locale: input.locale ?? "cs",
        messages: [{ role: "user", content: `${input.system.slice(0, 6000)}\n\n${input.user.slice(0, 14000)}` }],
      }),
      signal: input.signal,
    });
    if (!res.ok) throw new Error(res.status === 401 ? "access" : res.status === 429 ? "limit" : "failed");
    const { reply } = await res.json() as { reply?: string };
    if (!reply?.trim()) throw new Error("failed");
    return reply.trim();
  },
};
