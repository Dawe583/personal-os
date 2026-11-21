/**
 * Oh My Pi (omp) collab links, as printed by `/collab` in omp.
 *
 * Accepted forms: `<roomId>.<key>` (default relay), `host[:port]/r/<roomId>.<key>`,
 * `wss://host/r/<roomId>.<key>`, browser deep links `https://my.omp.sh/#<link>`, and the
 * legacy `#<key>` forms. The key is 32 bytes (view only) or 48 bytes (key + 16-byte write token).
 */

export const DEFAULT_RELAY_URL = "wss://my.omp.sh";
export const ROOM_KEY_BYTES = 32;
export const WRITE_TOKEN_BYTES = 16;

export interface CollabLink {
  /** wss://host[:port]/r/<roomId>, without query or fragment. */
  wsUrl: string;
  roomId: string;
  key: Uint8Array;
  /** Present only in full-control links. */
  writeToken?: Uint8Array;
}

const ROOM_PATH_RE = /^\/r\/([A-Za-z0-9_-]{10,64})(?:\.([A-Za-z0-9_-]+))?$/;
const BARE_LINK_RE = /^([A-Za-z0-9_-]{10,64})[#.]([A-Za-z0-9_-]+)$/;
const B64URL_RE = /^[A-Za-z0-9_-]+$/;
const LOCAL_HOSTNAMES = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

export function encodeBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeBase64Url(text: string): Uint8Array | null {
  if (!B64URL_RE.test(text)) return null;
  const base64 = text.replaceAll("-", "+").replaceAll("_", "/");
  const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
  let binary: string;
  try {
    binary = atob(padded);
  } catch {
    return null;
  }
  return Uint8Array.from(binary, (c) => c.charCodeAt(0));
}

function relayOrigin(raw: string): string | null {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  const secure = url.protocol === "wss:" || url.protocol === "https:";
  if (!secure && url.protocol !== "ws:" && url.protocol !== "http:") return null;
  if (!secure && !LOCAL_HOSTNAMES.has(url.hostname)) return null;
  return `${secure ? "wss:" : "ws:"}//${url.hostname}${url.port ? `:${url.port}` : ""}`;
}

export function parseCollabLink(link: string): CollabLink | null {
  let text = link.trim().replace(/%23/gi, "#");
  if (!text) return null;
  const bare = BARE_LINK_RE.exec(text);
  if (bare) text = `${DEFAULT_RELAY_URL}/r/${bare[1]}.${bare[2]}`;
  else if (!text.includes("://")) text = `wss://${text}`;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const fragment = url.hash.replace(/^#/, "");
  const isHttp = url.protocol === "http:" || url.protocol === "https:";
  if (isHttp && fragment) {
    const inner = parseCollabLink(fragment);
    if (inner) return inner;
  }
  const origin = relayOrigin(url.origin);
  if (!origin) return null;
  const match = ROOM_PATH_RE.exec(url.pathname);
  if (!match) return !isHttp && fragment ? parseCollabLink(fragment) : null;
  const secret = decodeBase64Url(match[2] ?? fragment);
  if (!secret || (secret.byteLength !== ROOM_KEY_BYTES && secret.byteLength !== ROOM_KEY_BYTES + WRITE_TOKEN_BYTES)) return null;
  return {
    wsUrl: `${origin}/r/${match[1]}`,
    roomId: match[1],
    key: secret.slice(0, ROOM_KEY_BYTES),
    writeToken: secret.byteLength > ROOM_KEY_BYTES ? secret.slice(ROOM_KEY_BYTES) : undefined,
  };
}

/** Inverse of {@link parseCollabLink}, in the compact form omp prints. */
export function formatCollabLink(link: CollabLink): string {
  const secret = new Uint8Array([...link.key, ...(link.writeToken ?? [])]);
  const origin = link.wsUrl.slice(0, link.wsUrl.indexOf("/r/"));
  const room = `${link.roomId}.${encodeBase64Url(secret)}`;
  if (origin === DEFAULT_RELAY_URL) return room;
  return `${origin.startsWith("wss://") ? origin.slice("wss://".length) : origin}/r/${room}`;
}
