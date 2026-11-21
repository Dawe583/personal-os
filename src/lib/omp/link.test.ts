import { describe, expect, it } from "vitest";
import { DEFAULT_RELAY_URL, encodeBase64Url, formatCollabLink, parseCollabLink } from "./link";

const ROOM = "mgAYTZwEnpRQtca0CTgn-Q";
const key = Uint8Array.from({ length: 32 }, (_, i) => i);
const token = Uint8Array.from({ length: 16 }, (_, i) => 200 + i);
const full = encodeBase64Url(new Uint8Array([...key, ...token]));
const view = encodeBase64Url(key);

describe("parseCollabLink", () => {
  it("reads a bare full-control link against the default relay", () => {
    const link = parseCollabLink(`${ROOM}.${full}`);
    expect(link?.wsUrl).toBe(`${DEFAULT_RELAY_URL}/r/${ROOM}`);
    expect(link?.key).toEqual(key);
    expect(link?.writeToken).toEqual(token);
  });

  it("reads a view-only link without a write token", () => {
    expect(parseCollabLink(`${ROOM}.${view}`)?.writeToken).toBeUndefined();
  });

  it("reads browser deep links, custom relays and legacy forms", () => {
    expect(parseCollabLink(`https://my.omp.sh/#${ROOM}.${full}`)?.roomId).toBe(ROOM);
    expect(parseCollabLink(`my.omp.sh/#${ROOM}.${full}`)?.roomId).toBe(ROOM);
    expect(parseCollabLink(`relay.example.com:8443/r/${ROOM}.${view}`)?.wsUrl).toBe(`wss://relay.example.com:8443/r/${ROOM}`);
    expect(parseCollabLink(`https://web.example/collab/#relay.example.com/r/${ROOM}.${view}`)?.wsUrl).toBe(`wss://relay.example.com/r/${ROOM}`);
    expect(parseCollabLink(`https://relay.example.com/r/${ROOM}#${view}`)?.wsUrl).toBe(`wss://relay.example.com/r/${ROOM}`);
    expect(parseCollabLink(`${ROOM}%23${view}`)?.roomId).toBe(ROOM);
    expect(parseCollabLink(`  ws://localhost:7475/r/${ROOM}.${view}\n`)?.wsUrl).toBe(`ws://localhost:7475/r/${ROOM}`);
  });

  it("rejects plain ws to remote hosts, wrong key sizes and junk", () => {
    expect(parseCollabLink(`ws://relay.example.com/r/${ROOM}.${view}`)).toBeNull();
    expect(parseCollabLink(`${ROOM}.${encodeBase64Url(key.slice(0, 20))}`)).toBeNull();
    expect(parseCollabLink("hello world")).toBeNull();
    expect(parseCollabLink("")).toBeNull();
  });
});

describe("formatCollabLink", () => {
  it("round-trips the compact forms omp prints", () => {
    for (const text of [`${ROOM}.${full}`, `${ROOM}.${view}`, `relay.example.com/r/${ROOM}.${view}`, `ws://localhost:7475/r/${ROOM}.${full}`]) {
      expect(formatCollabLink(parseCollabLink(text)!)).toBe(text);
    }
  });
});
