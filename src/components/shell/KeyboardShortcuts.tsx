"use client";

import { CalendarDots, Columns, Keyboard, MagnifyingGlass, NotePencil, PlusCircle, Sparkle, type Icon } from "@phosphor-icons/react";
import { Dialog } from "@/components/ui/overlays";
import { Kbd } from "@/components/ui/primitives";
import { useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { SPOTLIGHT_PREFIXES } from "@/lib/spotlight";
import { restoreShortcutsFocus, useUI } from "@/lib/ui";

type Shortcut = [label: MessageKey, ...keys: string[]];

const groups: { title: MessageKey; icon: Icon; shortcuts: Shortcut[] }[] = [
  { title: "shortcuts.global", icon: Keyboard, shortcuts: [
    ["shortcuts.spotlight", "⌘+K", "Ctrl+K", "/"],
    ["shortcuts.capture", "N", "C"],
    ["shortcuts.title", "?"],
    ["shortcuts.close", "Esc"],
  ] },
  { title: "shortcuts.inSpotlight", icon: MagnifyingGlass, shortcuts: [
    ["shortcuts.results", "↑", "↓", "Ctrl+J", "Ctrl+N", "Ctrl+P"],
    ["shortcuts.resultGroup", "Alt+↑", "Alt+↓"],
    ["shortcuts.resultEdge", "Home", "End"],
    ["shortcuts.selectResult", "Enter"],
    ...Object.entries(SPOTLIGHT_PREFIXES).map(([key, mode]): Shortcut => [`palette.mode.${mode}`, key]),
  ] },
  { title: "capture.title", icon: PlusCircle, shortcuts: [
    ["shortcuts.saveTask", "Enter"],
    ["shortcuts.saveNote", "⌘+Enter", "Ctrl+Enter"],
  ] },
  { title: "tasks.view.calendar", icon: CalendarDots, shortcuts: [
    ["shortcuts.calendarMove", "←", "↑", "↓", "→"],
    ["shortcuts.calendarWeek", "Home", "End"],
    ["shortcuts.calendarMonth", "Page Up", "Page Down"],
  ] },
  { title: "tasks.view.board", icon: Columns, shortcuts: [
    ["shortcuts.boardPickUp", "Space", "Enter"],
    ["shortcuts.boardMove", "←", "↑", "↓", "→"],
    ["shortcuts.boardDrop", "Space", "Enter", "Tab"],
    ["shortcuts.boardCancel", "Esc"],
    ["shortcuts.boardShift", "Shift+←", "Shift+→"],
  ] },
  { title: "nav.notes", icon: NotePencil, shortcuts: [
    ["notes.fmt.bold", "⌘+B", "Ctrl+B"],
    ["notes.fmt.italic", "⌘+I", "Ctrl+I"],
    ["shortcuts.noteTag", "Enter", ",", "Space"],
    ["shortcuts.graphOpen", "Enter", "Space"],
  ] },
  { title: "nav.assistant", icon: Sparkle, shortcuts: [
    ["assistant.send", "Enter"],
    ["shortcuts.newLine", "Shift+Enter"],
  ] },
];

export function KeyboardShortcuts() {
  const t = useT();
  const open = useUI((s) => s.shortcutsOpen);
  const close = useUI((s) => s.closeShortcuts);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !next && close()}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        restoreShortcutsFocus();
      }}
      title={t("shortcuts.title")}
      description={t("shortcuts.description")}
      className="sm:max-w-xl"
    >
      <div className="space-y-4">
        {groups.map(({ title, icon: Icon, shortcuts }) => (
          <section key={title} className="rounded-2xl border border-hairline bg-fill px-3.5 py-2.5">
            <h3 className="mb-1 flex items-center gap-2 text-xs font-semibold text-fg-muted">
              <Icon aria-hidden className="size-4 text-accent-text" />
              {t(title)}
            </h3>
            <dl className="divide-y divide-hairline">
              {shortcuts.map(([label, ...keys]) => (
                <div key={label} className="flex items-center justify-between gap-3 py-1.5 text-[13px]">
                  <dt>{t(label)}</dt>
                  <dd className="flex max-w-[55%] shrink-0 flex-wrap justify-end gap-1">
                    {keys.map((key) => <Kbd key={key}>{key === "Space" ? t("shortcuts.space") : key}</Kbd>)}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
    </Dialog>
  );
}
