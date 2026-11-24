import { BACKUP_APP } from "./backup";

/**
 * Password-encrypted backup envelope. The plain backup JSON is encrypted with AES-256-GCM under a key derived from the
 * password with PBKDF2-SHA-256. Nothing about the contents is readable without the password; GCM also detects any
 * change to the file, so a wrong password and a damaged file look the same.
 */

export const ENCRYPTED_FORMAT = "encrypted";
export const ENCRYPTED_VERSION = 1;
export const MIN_PASSWORD_LENGTH = 8;
const ITERATIONS = 600_000;

export interface EncryptedBackup {
  app: typeof BACKUP_APP;
  format: typeof ENCRYPTED_FORMAT;
  version: typeof ENCRYPTED_VERSION;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string };
  cipher: { name: "AES-GCM"; iv: string };
  data: string;
}

export class EncryptedBackupError extends Error {
  constructor(readonly reason: "password" | "shape") {
    super(reason);
  }
}

const toBase64 = (bytes: Uint8Array) => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join(""));
const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number, usages: KeyUsage[] = ["encrypt", "decrypt"]) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(password.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, material, { name: "AES-GCM", length: 256 }, false, usages);
}

/** A derived, non-extractable, encrypt-only key that automatic backups reuse, so the password itself is never stored. */
export interface BackupKey {
  key: CryptoKey;
  salt: string;
  iterations: number;
}

export async function createBackupKey(password: string, iterations: number = ITERATIONS): Promise<BackupKey> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { key: await deriveKey(password, salt, iterations, ["encrypt"]), salt: toBase64(salt), iterations };
}

/** Same envelope as `encryptBackup` under a prepared key; every call gets a fresh random nonce. */
export async function encryptWithKey(plain: string, { key, salt, iterations }: BackupKey): Promise<EncryptedBackup> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain)));
  return {
    app: BACKUP_APP,
    format: ENCRYPTED_FORMAT,
    version: ENCRYPTED_VERSION,
    kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt },
    cipher: { name: "AES-GCM", iv: toBase64(iv) },
    data: toBase64(data),
  };
}

export async function encryptBackup(plain: string, password: string, iterations: number = ITERATIONS): Promise<EncryptedBackup> {
  return encryptWithKey(plain, await createBackupKey(password, iterations));
}

/** True for the envelope `encryptBackup` writes, checked without the password. */
export function isEncryptedBackup(value: unknown): value is EncryptedBackup {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return v.app === BACKUP_APP && v.format === ENCRYPTED_FORMAT;
}

/** Reads a file's text as an encrypted envelope, or returns undefined for anything else (a plain backup, bad JSON). */
export function readEncryptedBackup(text: string): EncryptedBackup | undefined {
  try {
    const parsed: unknown = JSON.parse(text);
    return isEncryptedBackup(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function decryptBackup(envelope: EncryptedBackup, password: string): Promise<string> {
  const { kdf, cipher, data, version } = envelope;
  const valid =
    version === ENCRYPTED_VERSION &&
    kdf?.name === "PBKDF2" && kdf.hash === "SHA-256" && Number.isSafeInteger(kdf.iterations) && kdf.iterations >= 1 && kdf.iterations <= 10_000_000 &&
    cipher?.name === "AES-GCM" && typeof kdf.salt === "string" && typeof cipher.iv === "string" && typeof data === "string";
  if (!valid) throw new EncryptedBackupError("shape");
  let salt: Uint8Array<ArrayBuffer>, iv: Uint8Array<ArrayBuffer>, bytes: Uint8Array<ArrayBuffer>;
  try {
    [salt, iv, bytes] = [fromBase64(kdf.salt), fromBase64(cipher.iv), fromBase64(data)];
  } catch {
    throw new EncryptedBackupError("shape");
  }
  if (salt.length < 16 || iv.length !== 12) throw new EncryptedBackupError("shape");
  const key = await deriveKey(password, salt, kdf.iterations);
  try {
    return new TextDecoder().decode(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, bytes));
  } catch {
    throw new EncryptedBackupError("password");
  }
}
