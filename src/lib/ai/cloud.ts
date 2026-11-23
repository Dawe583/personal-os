import type { AiProvider, AiCompleteInput } from "./providers";
import { CLOUD_HISTORY_LIMIT, CLOUD_MESSAGE_LIMIT, isAssistantConfigured } from "../assistant-client";
import { readVoiceCloudToken } from "@/features/voice/cloudToken";

/**
 * The existing /api/assistant with its access token, quota and caps.
 * Reached only for areas the user allowed; the token stays on this device.
 */
/** Splits a long prompt into non-empty chunks of at most CLOUD_MESSAGE_LIMIT, breaking on whitespace. */
function chunked(text: string): string[] {
  const out: string[] = [];
  let rest = text;
  while (rest.length && out.length < CLOUD_HISTORY_LIMIT) {
    let end = Math.min(rest.length, CLOUD_MESSAGE_LIMIT);
    if (end < rest.length) {
      const boundary = Math.max(rest.lastIndexOf("\n", end), rest.lastIndexOf(" ", end));
      if (boundary > 0) end = boundary + 1;
    }
    const part = rest.slice(0, end).trim();
    rest = rest.slice(end);
    if (part) out.push(part);
  }
  return out.length ? out : [""];
}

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
        // parseConversation caps each message at CLOUD_MESSAGE_LIMIT: send the
        // prompt as consecutive user chunks rather than one oversized message.
        messages: chunked(`${input.system.slice(0, 3000)}\n\n${input.user.slice(0, CLOUD_HISTORY_LIMIT * CLOUD_MESSAGE_LIMIT - 3200)}`).map((content) => ({ role: "user" as const, content })),
      }),
      signal: input.signal,
    });
    if (!res.ok) throw new Error(res.status === 401 ? "access" : res.status === 429 ? "limit" : "failed");
    const { reply } = await res.json() as { reply?: string };
    if (!reply?.trim()) throw new Error("failed");
    return reply.trim();
  },
};
