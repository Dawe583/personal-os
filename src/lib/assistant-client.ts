import type { ChatAction, ChatMessage, Locale } from "./types";

export const CLOUD_MESSAGE_LIMIT = 1500;
export const CLOUD_HISTORY_LIMIT = 8;

export async function isAssistantConfigured(signal: AbortSignal) {
  try {
    const res = await fetch("/api/assistant", { cache: "no-store", signal });
    return res.ok && (await res.json()).configured === true;
  } catch {
    return false;
  }
}

export async function askModel(chat: ChatMessage[], locale: Locale, access: string, signal: AbortSignal) {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${access}` },
    body: JSON.stringify({
      locale,
      messages: chat.filter((message) => message.source === "model").slice(-CLOUD_HISTORY_LIMIT).map(({ role, content }) => ({
        role, content: content.slice(0, CLOUD_MESSAGE_LIMIT),
      })),
    }),
    signal,
  });
  if (!res.ok) throw new Error(res.status === 401 ? "access" : res.status === 429 ? "limit" : "failed");
  const result = await res.json() as { reply?: string; actions?: ChatAction[] };
  if (!result.reply) throw new Error("failed");
  return { content: result.reply, actions: result.actions };
}
