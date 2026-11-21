import { afterEach, describe, expect, it, vi } from "vitest";
import { CollabClient, type CollabWebSocket } from "./client";
import { encodeBase64Url } from "./link";
import { importRoomKey, openFrame, sealFrame, type GuestFrame, type HostFrame, type SessionState } from "./wire";

const ROOM = "mgAYTZwEnpRQtca0CTgn-Q";
const key = Uint8Array.from({ length: 32 }, (_, i) => i);
const token = Uint8Array.from({ length: 16 }, (_, i) => 100 + i);
const FULL = `${ROOM}.${encodeBase64Url(new Uint8Array([...key, ...token]))}`;
const VIEW = `${ROOM}.${encodeBase64Url(key)}`;

const state: SessionState = { isStreaming: false, queuedMessageCount: 0, cwd: "/repo", participants: [{ name: "host", role: "host" }] };
const welcome: HostFrame = { t: "welcome", proto: 3, header: { type: "session", id: "s1", timestamp: "", cwd: "/repo", title: "Fix bug" }, state, agents: [], entryCount: 0 };

class FakeSocket implements CollabWebSocket {
  binaryType: BinaryType = "blob";
  readyState = 0;
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  sent: Uint8Array[] = [];
  constructor(readonly url: string) {}
  send(data: Uint8Array) { this.sent.push(data); }
  close() { this.readyState = 3; }
  open() { this.readyState = 1; this.onopen?.(new Event("open")); }
  async host(frame: HostFrame) {
    const sealed = await sealFrame(await importRoomKey(key), frame, 0);
    this.onmessage?.({ data: sealed.buffer } as MessageEvent);
  }
  async frames() {
    const k = await importRoomKey(key);
    return Promise.all(this.sent.map(async (d) => (await openFrame<GuestFrame>(k, d)).frame));
  }
}

function setup(link: string) {
  const sockets: FakeSocket[] = [];
  const client = new CollabClient(link, "Personal OS", (url) => {
    const socket = new FakeSocket(url);
    sockets.push(socket);
    return socket;
  });
  client.connect();
  return { client, sockets };
}

afterEach(() => vi.useRealTimers());

describe("CollabClient", () => {
  it("joins as a guest and says hello with the write token", async () => {
    const { client, sockets } = setup(FULL);
    expect(sockets[0].url).toBe(`wss://my.omp.sh/r/${ROOM}?role=guest`);
    sockets[0].open();
    await vi.waitFor(() => expect(sockets[0].sent).toHaveLength(1));
    expect(await sockets[0].frames()).toEqual([{ t: "hello", proto: 3, name: "Personal OS", writeToken: encodeBase64Url(token) }]);
    expect(client.getSnapshot().phase).toBe("waiting");
  });

  it("mirrors the host session and forwards prompts once live", async () => {
    const { client, sockets } = setup(FULL);
    sockets[0].open();
    await sockets[0].host(welcome);
    await vi.waitFor(() => expect(client.getSnapshot().phase).toBe("live"));
    expect(client.getSnapshot().header?.title).toBe("Fix bug");
    expect(client.sendPrompt("  run tests ")).toBe(true);
    expect(client.sendAbort()).toBe(true);
    await vi.waitFor(() => expect(sockets[0].sent).toHaveLength(3));
    expect((await sockets[0].frames()).slice(1)).toEqual([{ t: "prompt", text: "run tests" }, { t: "abort" }]);
  });

  it("keeps view-only links read-only", async () => {
    const { client, sockets } = setup(VIEW);
    sockets[0].open();
    await sockets[0].host({ ...welcome, readOnly: true });
    await vi.waitFor(() => expect(client.getSnapshot().phase).toBe("live"));
    expect(client.getSnapshot().readOnly).toBe(true);
    expect(client.sendPrompt("hi")).toBe(false);
    expect(client.sendAbort()).toBe(false);
  });

  it("buffers snapshot chunks and live entries until the snapshot completes", () => {
    const client = new CollabClient(FULL, "x", () => new FakeSocket(""));
    const entry = (id: string, text: string) => ({ type: "message", id, timestamp: "", message: { role: "user" as const, content: text, timestamp: 0 } });
    client.applyFrame({ ...welcome, entryCount: 2 });
    client.applyFrame({ t: "snapshot-chunk", entries: [entry("a", "one")], final: false });
    expect(client.getSnapshot().loading).toEqual({ received: 1, total: 2 });
    client.applyFrame({ t: "entry", entry: entry("c", "three") });
    client.applyFrame({ t: "snapshot-chunk", entries: [entry("b", "two")], final: true });
    expect(client.getSnapshot().entries.map((e) => e.id)).toEqual(["a", "b", "c"]);
    expect(client.getSnapshot().loading).toBeNull();
    client.applyFrame({ t: "entry", entry: entry("c", "three") });
    expect(client.getSnapshot().entries).toHaveLength(3);
  });

  it("tracks streaming, tools, dialogs and notices", () => {
    const client = new CollabClient(FULL, "x", () => new FakeSocket(""));
    client.applyFrame(welcome);
    const message = { role: "assistant" as const, content: [{ type: "text" as const, text: "Hi" }], model: "m", stopReason: "stop", timestamp: 0 };
    client.applyFrame({ t: "event", event: { type: "agent_start" } });
    client.applyFrame({ t: "event", event: { type: "message_update", message } });
    client.applyFrame({ t: "event", event: { type: "tool_execution_start", toolCallId: "t1", toolName: "bash", args: {} } });
    client.applyFrame({ t: "ui-request", request: { reqId: 4, kind: "select", title: "Allow?", options: ["Yes", "No"] } });
    client.applyFrame({ t: "event", event: { type: "notice", level: "warning", message: "careful" } });
    let s = client.getSnapshot();
    expect([s.working, s.stream?.content, s.tools.map((t) => t.name), s.uiRequest?.reqId, s.notices[0].message]).toEqual([true, message.content, ["bash"], 4, "careful"]);
    client.applyFrame({ t: "ui-request-end", reqId: 4 });
    client.applyFrame({ t: "event", event: { type: "agent_end" } });
    s = client.getSnapshot();
    expect([s.working, s.stream, s.tools, s.uiRequest]).toEqual([false, null, [], null]);
  });

  it("queues concurrent dialogs and shows the next once one is answered", () => {
    const client = new CollabClient(FULL, "x", () => new FakeSocket(""));
    client.applyFrame(welcome);
    client.applyFrame({ t: "ui-request", request: { reqId: 1, kind: "select", title: "First?", options: ["Yes"] } });
    client.applyFrame({ t: "ui-request", request: { reqId: 2, kind: "editor", title: "Second?" } });
    expect(client.getSnapshot().uiRequest?.reqId).toBe(1);
    client.sendUiResponse(1, "Yes");
    expect(client.getSnapshot().uiRequest?.reqId).toBe(2);
    client.applyFrame({ t: "ui-request-end", reqId: 2 });
    expect(client.getSnapshot().uiRequest).toBeNull();
  });

  it("reconnects after a dropped connection and ends on bye or fatal close codes", async () => {
    vi.useFakeTimers();
    const { client, sockets } = setup(FULL);
    sockets[0].open();
    sockets[0].onclose?.({ code: 1006, reason: "" } as CloseEvent);
    expect(client.getSnapshot().phase).toBe("reconnecting");
    vi.advanceTimersByTime(2_000);
    expect(sockets).toHaveLength(2);
    sockets[1].onclose?.({ code: 4029, reason: "" } as CloseEvent);
    expect(client.getSnapshot()).toMatchObject({ phase: "ended", endedReason: "room is full" });
    vi.advanceTimersByTime(60_000);
    expect(sockets).toHaveLength(2);
  });

  it("ends when the host says goodbye or the key is wrong", async () => {
    const { client, sockets } = setup(FULL);
    sockets[0].open();
    await sockets[0].host({ t: "bye", reason: "session ended" });
    await vi.waitFor(() => expect(client.getSnapshot().endedReason).toBe("session ended"));

    const other = setup(FULL);
    other.sockets[0].open();
    const sealed = await sealFrame(await importRoomKey(key.map((b) => b ^ 1)), welcome);
    other.sockets[0].onmessage?.({ data: sealed.buffer } as MessageEvent);
    await vi.waitFor(() => expect(other.client.getSnapshot().endedReason).toBe("wrong key or corrupted frame"));
  });
});
