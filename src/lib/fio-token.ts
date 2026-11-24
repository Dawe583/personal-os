import type { ID } from "./types";

const key = (accountId: ID) => `personal-os:fio-token:v1:${accountId}`;

/** A Fio token lives on this device only: never in the workspace, a backup or sync. */
export const fioToken = (accountId: ID) => {
  try {
    return localStorage.getItem(key(accountId)) ?? "";
  } catch {
    return "";
  }
};

export function setFioToken(accountId: ID, token: string) {
  try {
    if (token.trim()) localStorage.setItem(key(accountId), token.trim());
    else localStorage.removeItem(key(accountId));
  } catch {
    /* storage unavailable */
  }
}
