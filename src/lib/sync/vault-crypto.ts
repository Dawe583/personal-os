import { decryptBackup, encryptBackup, isEncryptedBackup, type EncryptedBackup } from "../backup-crypto";
import type { RecordData, SyncKind } from "./types";

/** Keys for one account's encrypted records; both are non-extractable, so they can be kept on the device. */
export interface VaultKeys {
  seal: CryptoKey;
  name: CryptoKey;
}

/** The ciphertext the server stores for one record. */
export interface Sealed {
  v: 1;
  iv: string;
  ct: string;
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const utf8 = (text: string) => new TextEncoder().encode(text);

async function keysFrom(raw: Uint8Array<ArrayBuffer>): Promise<VaultKeys> {
  const root = await crypto.subtle.importKey("raw", raw, "HKDF", false, ["deriveKey"]);
  const params = (info: string) => ({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(32), info: utf8(info) });
  const [seal, name] = await Promise.all([
    crypto.subtle.deriveKey(params("personal-os sync records"), root, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]),
    crypto.subtle.deriveKey(params("personal-os sync ids"), root, { name: "HMAC", hash: "SHA-256", length: 256 }, false, ["sign"]),
  ]);
  return { seal, name };
}

/** A new random account key, wrapped by the passphrase in the same envelope as encrypted backups. */
export async function createVault(passphrase: string, iterations?: number): Promise<{ keys: VaultKeys; wrapped: EncryptedBackup }> {
  const raw = crypto.getRandomValues(new Uint8Array(32));
  return { keys: await keysFrom(raw), wrapped: await encryptBackup(toBase64(raw), passphrase, iterations) };
}

async function unwrap(wrapped: unknown, passphrase: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!isEncryptedBackup(wrapped)) throw new Error("Invalid key envelope");
  const raw = fromBase64(await decryptBackup(wrapped, passphrase));
  if (raw.length !== 32) throw new Error("Invalid key envelope");
  return raw;
}

/** Throws `EncryptedBackupError("password")` for a wrong passphrase. */
export async function openVault(wrapped: unknown, passphrase: string): Promise<VaultKeys> {
  return keysFrom(await unwrap(wrapped, passphrase));
}

/** The same account key under a new passphrase, so records already on the server stay readable. */
export async function rewrapVault(wrapped: unknown, current: string, next: string, iterations?: number): Promise<EncryptedBackup> {
  return encryptBackup(toBase64(await unwrap(wrapped, current)), next, iterations);
}

/** Opaque, stable server id for a record, so the server never learns which module or record it holds. */
export async function sealedId(keys: VaultKeys, kind: SyncKind, id: string): Promise<string> {
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", keys.name, utf8(`${kind}:${id}`)));
  return toBase64(mac).replace(/=+$/, "").replaceAll("+", "-").replaceAll("/", "_");
}

/** Encrypts a record (null for a deletion) bound to its server id, so the server cannot move it to another id. */
export async function seal(keys: VaultKeys, serverId: string, kind: SyncKind, id: string, data: RecordData | null): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = utf8(JSON.stringify({ k: kind, i: id, d: data }));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: utf8(serverId) }, keys.seal, plain));
  return { v: 1, iv: toBase64(iv), ct: toBase64(ct) };
}

export async function unseal(keys: VaultKeys, serverId: string, sealed: unknown): Promise<{ kind: string; id: string; data: RecordData | null }> {
  const s = sealed as Sealed | null;
  if (!s || s.v !== 1 || typeof s.iv !== "string" || typeof s.ct !== "string") throw new Error("Invalid sealed record");
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromBase64(s.iv), additionalData: utf8(serverId) }, keys.seal, fromBase64(s.ct));
  const { k, i, d } = JSON.parse(new TextDecoder().decode(plain)) as { k: unknown; i: unknown; d: unknown };
  if (typeof k !== "string" || typeof i !== "string" || (d !== null && (typeof d !== "object" || Array.isArray(d)))) {
    throw new Error("Invalid sealed record");
  }
  if (await sealedId(keys, k as SyncKind, i) !== serverId) throw new Error("Sealed record under the wrong id");
  return { kind: k, id: i, data: d as RecordData | null };
}
