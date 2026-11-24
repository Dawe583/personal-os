"use client";

import { downloadDeviceBackup } from "../backup-device";
import { DB_KEY, saveWorkspace, snapshot, useStore } from "../store";
import { extraBackend } from "./extra-backend";
import { applyExtraRecords, extraRecords, isExtraKind, type ExtraData } from "./extra-records";
import { createStream } from "./record-sync";

const extra = createStream<ExtraData>({
  key: `${DB_KEY}:sync-extra:v1`,
  read: () => {
    const { habits, goals } = useStore.getState();
    return { habits, goals };
  },
  write: async (data) => {
    useStore.setState(data);
    if (!await saveWorkspace()) throw new Error("Workspace not saved");
  },
  empty: () => ({ habits: [], goals: [] }),
  records: extraRecords,
  apply: applyExtraRecords,
  counts: (data) => ({ habit: data.habits.length, goal: data.goals.length }),
  isKind: isExtraKind,
  backend: async (db, account) => extraBackend(db, account),
  watch: (changed) => useStore.subscribe((s, prev) => {
    if ((s.hydrated && !prev.hydrated) || s.habits !== prev.habits || s.goals !== prev.goals) changed();
  }),
  downloadAside: (aside) => downloadDeviceBackup({ ...snapshot(useStore.getState()), ...aside }),
});

export const {
  useView: useExtraSync, syncNow: syncExtraNow, setSession: setExtraSession, start: startExtraSync, preview: previewExtra,
  begin: beginExtra, pause: pauseExtra, resolveConflict: resolveExtra, confirmDeletes: confirmExtraDeletes, downloadAside: downloadExtraAside,
} = extra;
export { replaceWorkspaceWithSyncReview } from "./record-sync";
