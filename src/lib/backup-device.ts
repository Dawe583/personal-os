"use client";

import { PORTFOLIO_KEY, readFinanceBackup, usePortfolio } from "@/features/finance/portfolioState";
import { FINANCE_KEY, financePreferences, useFinance } from "@/features/finance/state";
import { FOCUS_KEY, readFocusHistory, timerOf, useFocus } from "@/features/focus/state";
import { backupFileName, createBackup, type Backup } from "./backup";
import { replaceSavedWorkspace, snapshot, useStore } from "./store";
import type { AppData } from "./types";

export function downloadDeviceBackup(data: AppData = snapshot(useStore.getState())) {
  const now = new Date();
  const blob = new Blob([JSON.stringify(createBackup(data, now, readFinanceBackup(), readFocusHistory()), null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = backupFileName(now);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}

function stageBackup({ finance, focus }: Backup) {
  const entries: [key: string, data: object][] = [];
  if (finance) {
    const { positions, alerts, customTickers: custom } = finance;
    entries.push([PORTFOLIO_KEY, { positions, alerts }], [FINANCE_KEY, { ...financePreferences(useFinance.getState()), custom }]);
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
  return rollback;
}

export async function restoreDeviceBackup(backup: Backup): Promise<boolean> {
  if (!await replaceSavedWorkspace(backup.data, () => stageBackup(backup))) return false;
  try {
    if (backup.finance) await Promise.all([usePortfolio.persist.rehydrate(), useFinance.persist.rehydrate()]);
    if (backup.focus) await useFocus.persist.rehydrate();
    return (!backup.finance || usePortfolio.persist.hasHydrated() && useFinance.persist.hasHydrated())
      && (!backup.focus || useFocus.persist.hasHydrated());
  } catch {
    return false;
  }
}
