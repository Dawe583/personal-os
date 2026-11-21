import { encodeBase64Url, parseCollabLink, type CollabLink } from "./link";
import {
  COLLAB_PROTO,
  importRoomKey,
  openFrame,
  sealFrame,
  type AgentEvent,
  type AgentSnapshot,
  type AssistantMessage,
  type CollabUiRequest,
  type GuestFrame,
  type HostFrame,
  type SessionEntry,
  type SessionHeader,
  type SessionState,
} from "./wire";

export type CollabPhase = "connecting" | "waiting" | "live" | "reconnecting" | "ended";

export interface ActiveTool { id: string; name: string; intent?: string }
export interface CollabNotice { id: number; level: "info" | "warning" | "error"; message: string }

export interface CollabSnapshot {
  phase: CollabPhase;
  endedReason: string | null;
  header: SessionHeader | null;
  state: SessionState | null;
  agents: readonly AgentSnapshot[];
  entries: readonly SessionEntry[];
  stream: AssistantMessage | null;
  tools: readonly ActiveTool[];
  working: boolean;
  readOnly: boolean;
  uiRequest: CollabUiRequest | null;
  notices: readonly CollabNotice[];
  loading: { received: number; total: number } | null;
}

/** Minimal WebSocket surface, so tests can drive the client without a relay. */
export interface CollabWebSocket {
  binaryType: BinaryType;
  readonly readyState: number;
  onopen: ((event: Event) => void) | null;
  onmessage: ((event: MessageEvent) => void) | null;
  onclose: ((event: CloseEvent) => void) | null;
  onerror: ((event: Event) => void) | null;
  send(data: Uint8Array<ArrayBuffer>): void;
  close(code?: number): void;
}

export type SocketFactory = (url: string) => CollabWebSocket;

const OPEN = 1;
const BACKOFF_BASE_MS = 1_000;
const BACKOFF_MAX_MS = 15_000;
const MAX_NOTICES = 4;
const RELAY_CLOSE_REASONS: Record<number, string> = {
  4001: "room closed",
  4004: "no such room",
  4009: "a host is already connected for this room",
  4029: "room is full",
};

const defaultFactory: SocketFactory = (url) => new WebSocket(url);

/**
 * Guest side of an omp `/collab` room: joins through the relay, mirrors the host session and,
 * when the link carries a write token, forwards prompts and controls. Subscribe with
 * `useSyncExternalStore(client.subscribe, client.getSnapshot)`.
 */
export class CollabClient {
  readonly link: CollabLink;
  #name: string;
  #factory: SocketFactory;
  #key: Promise<CryptoKey>;
  #ws: CollabWebSocket | null = null;
  #closed = false;
  #attempt = 0;
  #retryTimer: ReturnType<typeof setTimeout> | undefined;
  #pendingSnapshot: { entries: SessionEntry[]; live: SessionEntry[] } | null = null;
  #noticeId = 0;
  /** Pending host dialogs, oldest first; the snapshot shows the head. */
  #uiQueue: CollabUiRequest[] = [];
  /** Web Crypto may settle out of order; chaining keeps frames in wire order both ways. */
  #inbound: Promise<void> = Promise.resolve();
  #outbound: Promise<void> = Promise.resolve();
  #listeners = new Set<() => void>();
  #snapshot: CollabSnapshot;

  constructor(link: string | CollabLink, name: string, factory: SocketFactory = defaultFactory) {
    const parsed = typeof link === "string" ? parseCollabLink(link) : link;
    if (!parsed) throw new Error("Invalid omp collab link");
    this.link = parsed;
    this.#name = name;
    this.#factory = factory;
    this.#key = importRoomKey(parsed.key);
    this.#snapshot = {
      phase: "connecting", endedReason: null, header: null, state: null, agents: [], entries: [], stream: null,
      tools: [], working: false, readOnly: !parsed.writeToken, uiRequest: null, notices: [], loading: null,
    };
  }

  get canWrite() {
    return !this.#snapshot.readOnly && this.#snapshot.phase === "live";
  }

  subscribe = (listener: () => void) => {
    this.#listeners.add(listener);
    return () => void this.#listeners.delete(listener);
  };

  getSnapshot = () => this.#snapshot;

  connect() {
    if (this.#ws) return;
    this.#closed = false;
    this.#attempt = 0;
    this.#set({ phase: "connecting", endedReason: null });
    this.#open();
  }

  close(reason = "disconnected") {
    this.#closed = true;
    clearTimeout(this.#retryTimer);
    const ws = this.#ws;
    this.#ws = null;
    ws?.close(1000);
    this.#uiQueue = [];
    this.#set({ phase: "ended", endedReason: reason, working: false, uiRequest: null });
  }

  sendPrompt(text: string, followUp = false) {
    const trimmed = text.trim();
    if (!trimmed) return false;
    return this.#sendWrite(followUp ? { t: "prompt", text: trimmed, followUp: true } : { t: "prompt", text: trimmed });
  }

  sendAbort() { return this.#sendWrite({ t: "abort" }); }
  sendResume() { return this.#sendWrite({ t: "resume" }); }

  /** Answers the host's pending dialog; `undefined` cancels it. */
  sendUiResponse(reqId: number, value?: string) {
    if (!this.#sendWrite(value === undefined ? { t: "ui-response", reqId } : { t: "ui-response", reqId, value })) return false;
    this.#dropUiRequest(reqId);
    return true;
  }

  /** Test seam: applies a decrypted host frame directly. */
  applyFrame(frame: HostFrame) {
    this.#apply(frame);
  }

  #sendWrite(frame: GuestFrame) {
    if (!this.canWrite) return false;
    this.#send(frame);
    return true;
  }

  #send(frame: GuestFrame) {
    const ws = this.#ws;
    if (!ws || ws.readyState !== OPEN) return;
    this.#outbound = this.#outbound.then(async () => {
      const sealed = await sealFrame(await this.#key, frame);
      if (ws === this.#ws && ws.readyState === OPEN) ws.send(sealed);
    }).catch(() => {});
  }

  #open() {
    if (this.#closed) return;
    const ws = this.#factory(`${this.link.wsUrl}?role=guest`);
    ws.binaryType = "arraybuffer";
    this.#ws = ws;
    ws.onopen = () => {
      if (ws !== this.#ws) return;
      this.#attempt = 0;
      this.#set({ phase: "waiting" });
      const hello: GuestFrame = { t: "hello", proto: COLLAB_PROTO, name: this.#name };
      if (this.link.writeToken) hello.writeToken = encodeBase64Url(this.link.writeToken);
      this.#send(hello);
    };
    ws.onmessage = (event) => {
      if (ws !== this.#ws) return;
      if (typeof event.data === "string") {
        if (event.data.includes('"room-closed"')) this.#set({ phase: "reconnecting", working: false });
        return;
      }
      const data = new Uint8Array(event.data as ArrayBuffer);
      this.#inbound = this.#inbound.then(() => (ws === this.#ws ? this.#receive(data) : undefined)).catch(() => {});
    };
    ws.onclose = (event) => {
      if (ws !== this.#ws || this.#closed) return;
      this.#ws = null;
      const fatal = RELAY_CLOSE_REASONS[event.code];
      if (fatal && event.code !== 4001 && event.code !== 4004) return this.close(fatal);
      this.#set({ phase: "reconnecting", working: false });
      const delay = Math.min(BACKOFF_BASE_MS * 2 ** this.#attempt++, BACKOFF_MAX_MS);
      this.#retryTimer = setTimeout(() => this.#open(), delay * (0.75 + Math.random() * 0.5));
    };
    ws.onerror = () => {};
  }

  async #receive(data: Uint8Array) {
    let frame: HostFrame;
    try {
      frame = (await openFrame(await this.#key, data)).frame;
    } catch {
      return this.close("wrong key or corrupted frame");
    }
    this.#apply(frame);
  }

  #dropUiRequest(reqId: number) {
    if (!this.#uiQueue.some((r) => r.reqId === reqId)) return;
    this.#uiQueue = this.#uiQueue.filter((r) => r.reqId !== reqId);
    this.#set({ uiRequest: this.#uiQueue[0] ?? null });
  }

  #notice(level: CollabNotice["level"], message: string) {
    return [...this.#snapshot.notices, { id: ++this.#noticeId, level, message }].slice(-MAX_NOTICES);
  }

  #apply(frame: HostFrame) {
    const s = this.#snapshot;
    switch (frame.t) {
      case "welcome":
        this.#uiQueue = [];
        this.#pendingSnapshot = frame.entryCount > 0 ? { entries: [], live: [] } : null;
        return this.#set({
          phase: "live", uiRequest: null, header: frame.header, state: frame.state, agents: frame.agents, stream: null, tools: [],
          working: frame.state.isStreaming, readOnly: frame.readOnly ?? !this.link.writeToken,
          entries: frame.entryCount > 0 ? s.entries : [],
          loading: frame.entryCount > 0 ? { received: 0, total: frame.entryCount } : null,
        });
      case "snapshot-chunk": {
        const pending = this.#pendingSnapshot ?? { entries: [], live: [] };
        pending.entries.push(...frame.entries);
        if (!frame.final) {
          this.#pendingSnapshot = pending;
          return this.#set({ loading: { received: pending.entries.length, total: s.loading?.total ?? pending.entries.length } });
        }
        this.#pendingSnapshot = null;
        const ids = new Set(pending.entries.map((e) => e.id));
        return this.#set({ entries: [...pending.entries, ...pending.live.filter((e) => !ids.has(e.id))], loading: null });
      }
      case "entry": {
        if (this.#pendingSnapshot) return void this.#pendingSnapshot.live.push(frame.entry);
        if (s.entries.some((e) => e.id === frame.entry.id)) return;
        const done = frame.entry.type === "message" && "message" in frame.entry && frame.entry.message.role === "assistant";
        return this.#set({ entries: [...s.entries, frame.entry], stream: done ? null : s.stream });
      }
      case "event":
        return this.#applyEvent(frame.event);
      case "state":
        return this.#set({ state: frame.state, working: frame.state.isStreaming || (s.working && s.stream !== null) });
      case "agents":
        return this.#set({ agents: frame.agents });
      case "ui-request":
        this.#uiQueue = [...this.#uiQueue.filter((r) => r.reqId !== frame.request.reqId), frame.request];
        return this.#set({ uiRequest: this.#uiQueue[0] });
      case "ui-request-end":
        return this.#dropUiRequest(frame.reqId);
      case "bye":
        return this.close(frame.reason);
      case "error":
        if (s.phase === "waiting") return this.close(frame.message);
        if (frame.resync && this.#ws) {
          this.#set({ phase: "waiting" });
          return this.#send({ t: "hello", proto: COLLAB_PROTO, name: this.#name, ...(this.link.writeToken ? { writeToken: encodeBase64Url(this.link.writeToken) } : {}) });
        }
        return this.#set({ notices: this.#notice("error", frame.message) });
    }
  }

  #applyEvent(event: AgentEvent) {
    const s = this.#snapshot;
    switch (event.type) {
      case "agent_start":
        return this.#set({ working: true });
      case "agent_end":
        return this.#set({ working: false, stream: null, tools: [] });
      case "message_start":
      case "message_update":
      case "message_end":
        return event.message.role === "assistant" ? this.#set({ stream: event.message }) : undefined;
      case "tool_execution_start":
        return this.#set({ tools: [...s.tools.filter((t) => t.id !== event.toolCallId), { id: event.toolCallId, name: event.toolName, intent: event.intent }] });
      case "tool_execution_end":
        return this.#set({ tools: s.tools.filter((t) => t.id !== event.toolCallId) });
      case "notice":
        return this.#set({ notices: this.#notice(event.level, event.message) });
      case "auto_retry_end":
        return event.success ? undefined : this.#set({ notices: this.#notice("error", event.finalError ?? "retry failed") });
    }
  }

  #set(patch: Partial<CollabSnapshot>) {
    this.#snapshot = { ...this.#snapshot, ...patch };
    for (const listener of this.#listeners) listener();
  }
}
