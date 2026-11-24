"use client";

import { PORTFOLIO_KEY, readFinanceBackup, usePortfolio } from "@/features/finance/portfolioState";
import { FINANCE_KEY, financePreferences, useFinance } from "@/features/finance/state";
import { FOCUS_KEY, holdFocusCompletion, readFocusHistory, timerOf, useFocus } from "@/features/focus/state";
import { readAiSettings } from "./ai/policy";
import { backupFileName, createBackup, type Backup, type FinanceBackup } from "./backup";
import { encryptBackup } from "./backup-crypto";
import { markBackup } from "./backup-health";
import { replaceSavedWorkspace, snapshot, useStore } from "./store";
import type { FocusHistory } from "./focus";
import type { AppData } from "./types";

function saveFile(text: string, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}

/** AI eval examples may hold client text, so they travel in backups only with the opt-in from Settings → AI. */
export const deviceBackup = (
  data: AppData = snapshot(useStore.getState()), now: Date = new Date(), finance = readFinanceBackup(), focus = readFocusHistory(),
) => {
  const shareExamples = readAiSettings().backupExamples;
  const stripped = shareExamples ? data : { ...data, aiExamples: [] };
  return createBackup(stripped, now, finance, focus);
};

/** A partial `data` (a rescue of recovered edits) is not a full backup, so it does not reset the reminder. */
export function downloadDeviceBackup(data?: AppData, finance?: FinanceBackup, focus?: FocusHistory) {
  const now = new Date();
  saveFile(JSON.stringify(deviceBackup(data, now, finance, focus), null, 2), backupFileName(now));
  if (!data) markBackup();
}

export async function downloadEncryptedDeviceBackup(password: string, data: AppData = snapshot(useStore.getState())) {
  const now = new Date();
  const envelope = await encryptBackup(JSON.stringify(deviceBackup(data, now)), password);
  saveFile(JSON.stringify(envelope, null, 2), backupFileName(now).replace(/\.json$/, "-encrypted.json"));
  markBackup();
}

function stageBackup({ finance, focus }: Backup) {
  const entries: [key: string, data: object][] = [];
  if (finance) {
    const { positions, alerts, trades, customTickers: custom, todayPins = [] } = finance;
    entries.push([PORTFOLIO_KEY, { positions, alerts, ...(trades ? { trades } : {}), fxRates: usePortfolio.getState().fxRates }], [FINANCE_KEY, { ...financePreferences(useFinance.getState()), custom, todayPins }]);
  }
  if (focus) entries.push([FOCUS_KEY, { ...timerOf(useFocus.getState()), log: focus.log }]);

  const written: { key: string; previous: string | null; next: string }[] = [];
  const rollback = () => {
    for (const { key, previous, next } of written.reverse()) {
      if (localStorage.getItem(key) !== next) continue;
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
  };
  try {
    for (const [key, state] of entries) {
      const previous = localStorage.getItem(key);
      const next = JSON.stringify({ state, version: 0 });
      localStorage.setItem(key, next);
      written.push({ key, previous, next });
    }
  } catch (error) {
    rollback();
    throw error;
  }
  return { rollback, isIntact: () => written.every(({ key, next }) => localStorage.getItem(key) === next) };
}

export async function restoreDeviceBackup(backup: Backup): Promise<boolean> {
  const resumeFocus = backup.focus && holdFocusCompletion();
  let staged: ReturnType<typeof stageBackup> | undefined;
  try {
    if (!await replaceSavedWorkspace(backup.data, () => {
      staged = stageBackup(backup);
      return staged.rollback;
    }) || !staged) return false;
    if (backup.finance) await Promise.all([usePortfolio.persist.rehydrate(), useFinance.persist.rehydrate()]);
    if (backup.focus) await useFocus.persist.rehydrate();
    return staged.isIntact()
      && (!backup.finance || usePortfolio.persist.hasHydrated() && useFinance.persist.hasHydrated())
      && (!backup.focus || useFocus.persist.hasHydrated());
  } catch {
    return false;
  } finally {
    resumeFocus?.();
  }
}
