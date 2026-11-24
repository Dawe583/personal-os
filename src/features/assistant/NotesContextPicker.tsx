"use client";

import { useState } from "react";
import { X } from "@/components/icons";
import { Card, Input } from "@/components/ui/primitives";
import { searchNotes } from "@/lib/domain";
import { useT } from "@/lib/i18n";
import { NOTE_CONTEXT_LIMIT } from "@/lib/note-context";
import type { Note } from "@/lib/types";

export function NotesContextPicker({ notes, selected, onChange, cloud }: {
  notes: Note[];
  selected: Note[];
  onChange: (ids: string[]) => void;
  cloud: boolean;
}) {
  const t = useT();
  const [query, setQuery] = useState("");
  const available = searchNotes(notes, query).filter((note) => !selected.some((item) => item.id === note.id));
  return (
    <Card className="space-y-3">
      <h2 className="text-sm font-semibold">{t("assistant.notes.title")}</h2>
      <p className="text-xs text-fg-muted">{t("assistant.notes.hint")}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("assistant.notes.selected")}>
        {selected.map((note) => (
          <button key={note.id} type="button" className="flex max-w-full items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-sm text-accent-text" aria-label={t("assistant.notes.remove", { title: note.title })} onClick={() => onChange(selected.filter((item) => item.id !== note.id).map((item) => item.id))}>
            <span className="truncate">{note.title || t("notes.untitled")}</span><X aria-hidden className="size-3.5 shrink-0" />
          </button>
        ))}
      </div>
      <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t("assistant.notes.search")} aria-label={t("assistant.notes.search")} />
      <ul className="max-h-40 space-y-1 overflow-y-auto" aria-label={t("assistant.notes.title")}>
        {available.map((note) => <li key={note.id}><button type="button" disabled={selected.length >= NOTE_CONTEXT_LIMIT} onClick={() => onChange([...selected.map((item) => item.id), note.id])} className="w-full rounded-lg px-2 py-1.5 text-left text-sm break-words hover:bg-fill disabled:opacity-40">{note.title || t("notes.untitled")}</button></li>)}
      </ul>
      {!available.length && <p className="text-xs text-fg-muted">{t("notes.noResults")}</p>}
      {cloud && <p role="status" className="text-xs text-warning">{t("assistant.notes.cloudHint", { count: selected.length })}</p>}
    </Card>
  );
}
