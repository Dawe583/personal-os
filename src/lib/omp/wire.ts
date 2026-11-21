/**
 * Oh My Pi collab wire format (protocol 3), mirrored from `@oh-my-pi/pi-wire`.
 *
 * Each binary relay message is `[4-byte big-endian peer id][12-byte IV][AES-256-GCM ciphertext]`;
 * the plaintext is one JSON frame. The relay never sees the room key, which lives in the link only.
 */

export const COLLAB_PROTO = 3;
const ENVELOPE_HEADER_LENGTH = 4;
const IV_LENGTH = 12;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export interface TextContent { type: "text"; text: string }
export interface ImageContent { type: "image"; data: string; mimeType: string }
export interface ThinkingContent { type: "thinking"; thinking: string }
export interface ToolCallContent { type: "toolCall"; id: string; name: string; arguments: Record<string, unknown>; intent?: string }
export type AssistantContent = TextContent | ThinkingContent | ToolCallContent | { type: "redactedThinking"; data: string };

export type WireMessage =
  | { role: "user"; content: string | (TextContent | ImageContent)[]; synthetic?: boolean; timestamp: number }
  | { role: "developer"; content: string | (TextContent | ImageContent)[]; timestamp: number }
  | { role: "assistant"; content: AssistantContent[]; model: string; stopReason: string; errorMessage?: string; timestamp: number }
  | { role: "toolResult"; toolCallId: string; toolName: string; content: (TextContent | ImageContent)[]; isError: boolean; timestamp: number };

export type AssistantMessage = Extract<WireMessage, { role: "assistant" }>;

export type SessionEntry =
  | { type: "message"; id: string; timestamp: string; message: WireMessage }
  | { type: "custom_message"; id: string; timestamp: string; customType: string; content: string | (TextContent | ImageContent)[]; details?: { from?: string }; display: boolean }
  | { type: "compaction"; id: string; timestamp: string; summary: string; shortSummary?: string }
  | { type: "model_change"; id: string; timestamp: string; model: string }
  | { type: string; id: string; timestamp: string };

export interface SessionHeader { type: "session"; id: string; title?: string; timestamp: string; cwd: string }

export interface Participant { name: string; role: "host" | "guest"; readOnly?: boolean }

export interface SessionState {
  isStreaming: boolean;
  queuedMessageCount: number;
  sessionName?: string;
  cwd: string;
  model?: { id: string; name: string; provider: string; contextWindow: number | null };
  thinkingLevel?: string;
  contextUsage?: { tokens: number | null; contextWindow: number | null; percent: number | null };
  participants: Participant[];
  isAborting?: boolean;
}

export interface AgentSnapshot { id: string; displayName: string; kind: "main" | "sub"; status: "running" | "idle" | "parked" | "aborted" }

export type CollabUiRequest = { reqId: number } & (
  | { kind: "select"; title: string; options: (string | { label: string; description?: string })[]; helpText?: string; approval?: boolean }
  | { kind: "editor"; title: string; prefill?: string }
);

export type AgentEvent =
  | { type: "agent_start" | "agent_end" | "turn_start" | "turn_end" }
  | { type: "message_start" | "message_update" | "message_end"; message: WireMessage }
  | { type: "tool_execution_start"; toolCallId: string; toolName: string; args: unknown; intent?: string }
  | { type: "tool_execution_update"; toolCallId: string; toolName: string; args: unknown; partialResult: unknown }
  | { type: "tool_execution_end"; toolCallId: string; toolName: string; result: unknown; isError?: boolean }
  | { type: "notice"; level: "info" | "warning" | "error"; message: string }
  | { type: "auto_retry_start"; attempt: number; maxAttempts: number; errorMessage: string }
  | { type: "auto_retry_end"; success: boolean; finalError?: string };

export type GuestFrame =
  | { t: "hello"; proto: number; name: string; writeToken?: string }
  | { t: "prompt"; text: string; followUp?: true }
  | { t: "ui-response"; reqId: number; value?: string }
  | { t: "abort" }
  | { t: "resume" };

export type HostFrame =
  | { t: "welcome"; proto: number; header: SessionHeader; state: SessionState; agents: AgentSnapshot[]; entryCount: number; readOnly?: boolean }
  | { t: "snapshot-chunk"; entries: SessionEntry[]; final: boolean }
  | { t: "entry"; entry: SessionEntry }
  | { t: "event"; event: AgentEvent }
  | { t: "state"; state: SessionState }
  | { t: "agents"; agents: AgentSnapshot[] }
  | { t: "ui-request"; request: CollabUiRequest }
  | { t: "ui-request-end"; reqId: number }
  | { t: "bye"; reason: string }
  | { t: "error"; message: string; resync?: true }
  | { t: "bus" | "transcript" };

export type WireFrame = GuestFrame | HostFrame;

export function importRoomKey(raw: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", new Uint8Array(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealFrame(key: CryptoKey, frame: WireFrame, peerId = 0): Promise<Uint8Array<ArrayBuffer>> {
  const iv = crypto.getRandomValues(new Uint8Array(IV_LENGTH));
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, encoder.encode(JSON.stringify(frame))));
  const out = new Uint8Array(ENVELOPE_HEADER_LENGTH + IV_LENGTH + cipher.byteLength);
  new DataView(out.buffer).setUint32(0, peerId, false);
  out.set(iv, ENVELOPE_HEADER_LENGTH);
  out.set(cipher, ENVELOPE_HEADER_LENGTH + IV_LENGTH);
  return out;
}

/** Throws when the frame is truncated or was sealed with another key. */
export async function openFrame<T extends WireFrame = HostFrame>(key: CryptoKey, data: Uint8Array): Promise<{ peerId: number; frame: T }> {
  if (data.byteLength <= ENVELOPE_HEADER_LENGTH + IV_LENGTH) throw new Error("Collab frame too short");
  const peerId = new DataView(data.buffer, data.byteOffset, ENVELOPE_HEADER_LENGTH).getUint32(0, false);
  const iv = data.slice(ENVELOPE_HEADER_LENGTH, ENVELOPE_HEADER_LENGTH + IV_LENGTH);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, data.slice(ENVELOPE_HEADER_LENGTH + IV_LENGTH));
  return { peerId, frame: JSON.parse(decoder.decode(plain)) as T };
}
