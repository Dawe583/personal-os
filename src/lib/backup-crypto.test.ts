import { describe, expect, it } from "vitest";
import { BACKUP_APP } from "./backup";
import { createBackupKey, decryptBackup, EncryptedBackupError, encryptBackup, encryptWithKey, isEncryptedBackup, readEncryptedBackup } from "./backup-crypto";

const plain = JSON.stringify({ app: BACKUP_APP, version: 4, data: { tasks: [{ title: "Tajný úkol ✓" }] } });
// Few iterations keep the tests fast; real exports use the default.
const fast = 1000;

describe("encrypted backups", () => {
  it("round-trips with the right password and hides the contents", async () => {
    const envelope = await encryptBackup(plain, "correct horse", fast);
    const text = JSON.stringify(envelope);
    expect(text).not.toContain("Tajný");
    expect(isEncryptedBackup(envelope)).toBe(true);
    expect(readEncryptedBackup(text)).toEqual(envelope);
    expect(await decryptBackup(readEncryptedBackup(text)!, "correct horse")).toBe(plain);
  });

  it("uses a fresh salt and nonce every time", async () => {
    const [a, b] = await Promise.all([encryptBackup(plain, "pw-12345", fast), encryptBackup(plain, "pw-12345", fast)]);
    expect(a.kdf.salt).not.toBe(b.kdf.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(a.data).not.toBe(b.data);
  });

  it("reuses a stored key for automatic backups that the password still opens", async () => {
    const key = await createBackupKey("correct horse", fast);
    const [a, b] = await Promise.all([encryptWithKey(plain, key), encryptWithKey(plain, key)]);
    expect(key.key.extractable).toBe(false);
    expect(key.key.usages).toEqual(["encrypt"]);
    expect(a.kdf.salt).toBe(key.salt);
    expect(a.cipher.iv).not.toBe(b.cipher.iv);
    expect(await decryptBackup(a, "correct horse")).toBe(plain);
    await expect(decryptBackup(b, "wrong horse")).rejects.toEqual(new EncryptedBackupError("password"));
  });

  it("rejects a wrong password and a tampered file the same way", async () => {
    const envelope = await encryptBackup(plain, "correct horse", fast);
    await expect(decryptBackup(envelope, "wrong horse")).rejects.toEqual(new EncryptedBackupError("password"));
    const bytes = Uint8Array.from(atob(envelope.data), (c) => c.charCodeAt(0));
    bytes[0] ^= 1;
    const tampered = { ...envelope, data: btoa(String.fromCharCode(...bytes)) };
    await expect(decryptBackup(tampered, "correct horse")).rejects.toEqual(new EncryptedBackupError("password"));
  });

  it("treats the same password with other Unicode normalization as equal", async () => {
    const envelope = await encryptBackup(plain, "heslo\u017E", fast);
    expect(await decryptBackup(envelope, "heslo\u007A\u030C")).toBe(plain);
  });

  it("rejects malformed envelopes before deriving a key", async () => {
    const envelope = await encryptBackup(plain, "pw-12345", fast);
    await expect(decryptBackup({ ...envelope, kdf: { ...envelope.kdf, iterations: 1e9 } }, "pw-12345")).rejects.toEqual(new EncryptedBackupError("shape"));
    await expect(decryptBackup({ ...envelope, cipher: { ...envelope.cipher, iv: "!!" } }, "pw-12345")).rejects.toEqual(new EncryptedBackupError("shape"));
  });

  it("does not mistake plain backups or bad JSON for encrypted ones", () => {
    expect(readEncryptedBackup(plain)).toBeUndefined();
    expect(readEncryptedBackup("{nope")).toBeUndefined();
    expect(isEncryptedBackup(null)).toBe(false);
  });
});
