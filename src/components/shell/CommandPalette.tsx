"use client";

import { Command } from "cmdk";
import { CircleCheck, FileText, ListPlus, Moon, NotebookPen, Search, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { Dialog as D } from "radix-ui";
import { useRef, useState, type ReactNode } from "react";
import { Kbd } from "@/components/ui/primitives";
import { matches, searchNotes } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { resolveTheme, useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import { NAV, SETTINGS_NAV } from "./nav";

const itemCls =
  "flex h-11 cursor-pointer items-center gap-3 rounded-xl px-3 text-sm outline-none select-none data-[selected=true]:bg-fill-strong [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-fg-muted";
const groupCls = "[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-2.5 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-semibold [&_[cmdk-group-heading]]:tracking-wide [&_[cmdk-group-heading]]:text-fg-subtle [&_[cmdk-group-heading]]:uppercase";

function PaletteBody() {
  const t = useT();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const tasks = useStore((s) => s.tasks);
  const notes = useStore((s) => s.notes);
  const theme = useStore((s) => s.settings.theme);
  const { setPalette, openCapture, openTask, openNote } = useUI.getState();

  const q = query.trim();
  const run = (fn: () => void) => () => {
    setPalette(false);
    fn();
  };
  const show = (label: string) => !q || matches(label, q);
  const taskHits = q ? tasks.filter((x) => matches(x.title, q)).slice(0, 6) : [];
  const noteHits = q ? searchNotes(notes, q).slice(0, 6) : [];
  const dark = resolveTheme(theme) === "dark";

  const actions: { label: string; icon: ReactNode; run: () => void }[] = [
    { label: t("palette.newTask"), icon: <ListPlus />, run: () => openCapture("task") },
    { label: t("palette.newNote"), icon: <NotebookPen />, run: () => openCapture("note") },
    {
      label: dark ? t("palette.lightMode") : t("palette.darkMode"),
      icon: dark ? <Sun /> : <Moon />,
      run: run(() => useStore.getState().setSettings({ theme: dark ? "light" : "dark" })),
    },
  ].filter((a) => show(a.label));
  const nav = [...NAV, SETTINGS_NAV].filter((n) => show(t(n.label)));

  return (
    <Command shouldFilter={false} loop label={t("shell.search")}>
      <div className="flex h-14 items-center gap-3 border-b border-hairline px-4">
        <Search className="size-[18px] shrink-0 text-fg-subtle" />
        <Command.Input value={query} onValueChange={setQuery} placeholder={t("palette.placeholder")} className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-fg-subtle" />
        <span className="hidden sm:inline-flex"><Kbd>esc</Kbd></span>
      </div>
      <Command.List label={t("palette.suggestions")} className="max-h-[min(64dvh,520px)] overflow-y-auto p-2">
        <Command.Empty className="px-3 py-8 text-center text-sm text-fg-muted">{t("palette.empty")}</Command.Empty>
        {taskHits.length > 0 && (
          <Command.Group heading={t("nav.tasks")} className={groupCls}>
            {taskHits.map((x) => (
              <Command.Item key={x.id} value={`task-${x.id}`} onSelect={() => openTask(x.id)} className={itemCls}>
                <CircleCheck />
                <span className={x.status === "done" ? "truncate text-fg-subtle line-through" : "truncate"}>{x.title}</span>
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {noteHits.length > 0 && (
          <Command.Group heading={t("nav.notes")} className={groupCls}>
            {noteHits.map((n) => (
              <Command.Item
                key={n.id}
                value={`note-${n.id}`}
                onSelect={() => {
                  openNote(n.id);
                  router.push("/notes");
                }}
                className={itemCls}
              >
                <FileText />
                <span className="truncate">{n.title || t("notes.untitled")}</span>
                {n.tags.length > 0 && <span className="ml-auto truncate text-xs text-fg-subtle">#{n.tags[0]}</span>}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {actions.length > 0 && (
          <Command.Group heading={t("palette.actions")} className={groupCls}>
            {actions.map((a) => (
              <Command.Item key={a.label} value={`action-${a.label}`} onSelect={a.run} className={itemCls}>
                {a.icon}
                {a.label}
              </Command.Item>
            ))}
          </Command.Group>
        )}
        {nav.length > 0 && (
          <Command.Group heading={t("palette.goTo")} className={groupCls}>
            {nav.map((n) => (
              <Command.Item key={n.href} value={`nav-${n.href}`} onSelect={run(() => router.push(n.href))} className={itemCls}>
                <n.icon />
                {t(n.label)}
              </Command.Item>
            ))}
          </Command.Group>
        )}
      </Command.List>
    </Command>
  );
}

export function CommandPalette() {
  const t = useT();
  const open = useUI((s) => s.paletteOpen);
  const setPalette = useUI((s) => s.setPalette);
  const returnFocus = useRef<HTMLElement | null>(null);
  return (
    <D.Root open={open} onOpenChange={setPalette}>
      <D.Portal>
        <D.Overlay className="fade-in fixed inset-0 z-50 bg-black/30 dark:bg-black/55" />
        <D.Content
          className="glass-strong fixed top-[max(env(safe-area-inset-top),12px)] left-1/2 z-50 w-[calc(100%-24px)] max-w-xl -translate-x-1/2 overflow-hidden rounded-[22px] outline-none sm:top-[14vh]"
          aria-describedby={undefined}
          onOpenAutoFocus={() => {
            const active = document.activeElement;
            returnFocus.current = active instanceof HTMLElement ? active : null;
          }}
          onCloseAutoFocus={() => {
            const { captureOpen, taskId } = useUI.getState();
            if (!captureOpen && !taskId && document.activeElement === document.body) {
              returnFocus.current?.focus({ preventScroll: true });
            }
          }}
        >
          <D.Title className="sr-only">{t("shell.search")}</D.Title>
          <PaletteBody />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
