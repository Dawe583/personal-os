import type { ChatAction, ChatMessage, Locale, Note } from "./types";

export const CLOUD_MESSAGE_LIMIT = 1500;
export const CLOUD_HISTORY_LIMIT = 8;
export const CLOUD_NOTE_LIMIT = 5;
export const CLOUD_NOTE_TITLE_LIMIT = 200;
export const CLOUD_NOTE_BODY_LIMIT = 6000;

export async function isAssistantConfigured(signal: AbortSignal) {
  try {
    const res = await fetch("/api/assistant", { cache: "no-store", signal });
    return res.ok && (await res.json()).configured === true;
  } catch {
    return false;
  }
}

export async function askModel(chat: ChatMessage[], locale: Locale, access: string, signal: AbortSignal, notes: Pick<Note, "title" | "body">[] = []) {
  const res = await fetch("/api/assistant", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${access}` },
    body: JSON.stringify({
      locale,
      ...(notes.length ? { notes: notes.slice(0, CLOUD_NOTE_LIMIT).map((note) => ({ title: note.title.slice(0, CLOUD_NOTE_TITLE_LIMIT), body: note.body.slice(0, CLOUD_NOTE_BODY_LIMIT) })) } : {}),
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
