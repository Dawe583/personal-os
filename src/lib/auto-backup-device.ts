"use client";

import { del, get, set } from "idb-keyval";
import { autoBackupDue, autoBackupName, staleAutoBackups } from "./auto-backup";
import { createBackupKey, encryptWithKey, type BackupKey } from "./backup-crypto";
import { deviceBackup } from "./backup-device";
import { markBackup, useBackupHealth } from "./backup-health";
import { useStore } from "./store";

/** Writes the encrypted backup to a folder the user picked, once a day while the app is open (Chromium desktop). */

const CONFIG_KEY = "personal-os:auto-backup:v1";
const LOCK = "personal-os:auto-backup";

type Permission = "granted" | "denied" | "prompt";
type Folder = FileSystemDirectoryHandle & {
  keys: () => AsyncIterable<string>;
  queryPermission?: (d: { mode: "readwrite" }) => Promise<Permission>;
  requestPermission?: (d: { mode: "readwrite" }) => Promise<Permission>;
};
type Picker = (options: { id?: string; mode: "readwrite"; startIn?: string }) => Promise<Folder>;

interface Config extends BackupKey {
  folder: Folder;
}

export type AutoBackupResult = "done" | "skipped" | "off" | "permission" | "failed";

const picker = (): Picker | undefined => (typeof window === "undefined" ? undefined : (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker);

export const canBackupToFolder = () => picker() !== undefined;

/** Must run straight from a click: browsers only open the folder picker with a user gesture. */
export async function pickBackupFolder(): Promise<Folder | undefined> {
  try {
    return await picker()?.({ id: "personal-os-backups", mode: "readwrite", startIn: "documents" });
  } catch {
    return undefined;
  }
}

export async function enableAutoBackup(folder: Folder, password: string): Promise<AutoBackupResult> {
  await set(CONFIG_KEY, { folder, ...(await createBackupKey(password)) } satisfies Config);
  useBackupHealth.setState({ folder: folder.name, needsPermission: false });
  return runAutoBackup(true);
}

export async function disableAutoBackup() {
  await del(CONFIG_KEY);
  useBackupHealth.setState({ folder: undefined, needsPermission: false, autoAt: undefined });
}

/** Re-grants folder access the browser dropped after a restart; also needs a click. */
export async function reconnectAutoBackup(): Promise<AutoBackupResult> {
  const config = await get<Config>(CONFIG_KEY);
  if (!config) return "off";
  if ((await config.folder.requestPermission?.({ mode: "readwrite" })) === "denied") return "permission";
  return runAutoBackup(true);
}

async function readConfig(): Promise<Config | undefined> {
  try {
    const config = await get<Config>(CONFIG_KEY);
    useBackupHealth.setState({ folder: config?.folder.name });
    return config;
  } catch {
    return undefined;
  }
}

async function write(config: Config) {
  const { folder } = config;
  const text = JSON.stringify(await encryptWithKey(JSON.stringify(deviceBackup()), config), null, 2);
  const file = await folder.getFileHandle(autoBackupName(), { create: true });
  const out = await file.createWritable();
  try {
    await out.write(text);
    await out.close();
  } catch (error) {
    await out.abort().catch(() => undefined);
    throw error;
  }
  const names: string[] = [];
  for await (const name of folder.keys()) names.push(name);
  await Promise.all(staleAutoBackups(names).map((name) => folder.removeEntry(name).catch(() => undefined)));
}

/** Backs up when a day has passed (or `force`), only from a workspace that loaded and saved cleanly. */
export async function runAutoBackup(force = false): Promise<AutoBackupResult> {
  const config = await readConfig();
  if (!config) return "off";
  const { hydrated, saveStatus } = useStore.getState();
  if (!hydrated || saveStatus === "readError" || saveStatus === "conflict") return "skipped";
  if (!force && !autoBackupDue(useBackupHealth.getState().autoAt)) return "skipped";
  if (((await config.folder.queryPermission?.({ mode: "readwrite" })) ?? "granted") !== "granted") {
    useBackupHealth.setState({ needsPermission: true });
    return "permission";
  }
  const run = async (lock: unknown): Promise<AutoBackupResult> => {
    // Another tab holds the lock and is writing the same file.
    if (lock === null) return "skipped";
    try {
      await write(config);
      markBackup(true);
      return "done";
    } catch {
      return "failed";
    }
  };
  return navigator.locks ? navigator.locks.request(LOCK, { ifAvailable: true }, run) : run(true);
}

/** Asks the browser not to evict offline data. Chromium decides silently; Firefox may ask once. */
export async function keepStorage(ask = true): Promise<boolean | undefined> {
  const storage = typeof navigator === "undefined" ? undefined : navigator.storage;
  if (!storage?.persisted) return undefined;
  let persisted = await storage.persisted().catch(() => false);
  if (!persisted && ask && storage.persist) persisted = await storage.persist().catch(() => false);
  useBackupHealth.setState({ persisted });
  return persisted;
}
