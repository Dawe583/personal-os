"use client";

import { noteHref } from "@/lib/note-link";
import { navigateOffline } from "@/lib/pwa";
import { useUI } from "@/lib/ui";

/** Select immediately for a warm transition; also carry the selection across a fresh offline shell. */
export function openWorkspaceNote(router: { push: (href: string) => void }, id: string, edit = false) {
  const ui = useUI.getState();
  if (edit) ui.startNote(id);
  else ui.openNote(id);
  const href = noteHref(id, edit);
  if (!navigateOffline(href)) router.push(href);
}
