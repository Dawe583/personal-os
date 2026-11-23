import type { AiProvider, AiCompleteInput } from "./providers";
import { validLanUrl, type AiSettings } from "./policy";

const trimSlash = (url: string) => url.trim().replace(/\/+$/, "");

/**
 * An OpenAI-compatible server on the local network (Ollama, LM Studio).
 * Requests go directly from the browser to that server — never through the
 * Personal OS backend. Browsers block plain-http calls from an HTTPS app except
 * to localhost, and the server must allow this origin (CORS); Settings explains both.
 */
export const lanProvider: AiProvider = {
  id: "lan",
  available: async (settings: AiSettings, signal: AbortSignal) => {
    const { baseUrl, model } = settings.lan;
    if (!validLanUrl(baseUrl) || !model.trim()) return { ok: false, reason: "not_configured" };
    if (typeof navigator !== "undefined" && !navigator.onLine) return { ok: false, reason: "offline" };
    try {
      const res = await fetch(`${trimSlash(baseUrl)}/models`, { signal, cache: "no-store" });
      if (!res.ok) return { ok: false, reason: "unreachable" };
      const data = await res.json().catch(() => null) as { data?: { id?: string }[] } | null;
      const models = Array.isArray(data?.data) ? data.data.map((m) => m.id).filter(Boolean) : [];
      const wanted = model.trim();
      // Ollama serves an untagged name as :latest; either form counts as installed.
      if (models.length > 0 && !models.some((m) => m === wanted || m === `${wanted}:latest`)) return { ok: false, reason: "not_configured" };
      return { ok: true, model: model.trim() };
    } catch {
      return { ok: false, reason: "unreachable" };
    }
  },
  complete: async (input: AiCompleteInput, settings: AiSettings) => {
    const { baseUrl, model } = settings.lan;
    const res = await fetch(`${trimSlash(baseUrl)}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: model.trim(),
        max_tokens: Math.min(input.maxTokens, 4000),
        messages: [
          { role: "system", content: input.system.slice(0, 8000) },
          { role: "user", content: input.user.slice(0, 16000) },
        ],
        stream: false,
      }),
      signal: input.signal,
    });
    if (!res.ok) throw new Error("failed");
    const data = await res.json() as { choices?: { message?: { content?: string } }[] };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) throw new Error("failed");
    return text;
  },
};
