"use client";

import { ArrowLeft, ArrowSquareOut, BookmarkSimple, BracketsSquare, CheckSquare, Code, Eye, FileText, Graph, LinkSimple, ListBullets, MagnifyingGlass, Notebook, PencilSimple, Plus, PushPin, TextB, TextH, TextItalic, Trash } from "@phosphor-icons/react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, EmptyState, Input, Segmented, Textarea } from "@/components/ui/primitives";
import { allTags, backlinksOf, findNoteByTitle, parseTags, searchNotes } from "@/lib/domain";
import { formatRelativeTime } from "@/lib/format";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { Note } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { withWikiLinks } from "@/lib/wiki";
import { createNoteDrafts } from "./drafts";
import { applyFormat, type FormatKind } from "./format";
import { NoteGraph } from "./NoteGraph";

const WIKI_HREF = "#note:";

function NoteBody({ note, onOpenTitle }: { note: Note; onOpenTitle: (title: string) => void }) {
  const t = useT();
  if (!note.body.trim()) return <p className="text-sm text-fg-subtle">{t("notes.emptyBody")}</p>;
  return (
    <div className="prose-note">
      <Markdown
        remarkPlugins={[remarkGfm]}
        urlTransform={(url) => url}
        components={{
          a: ({ href, children }) =>
            href?.startsWith(WIKI_HREF) ? (
              <button type="button" className="wikilink" onClick={() => onOpenTitle(decodeURIComponent(href.slice(WIKI_HREF.length)))}>
                {children}
              </button>
            ) : (
              <a href={/^(https?:|mailto:)/i.test(href ?? "") ? href : undefined} target="_blank" rel="noreferrer noopener">
                {children}
              </a>
            ),
        }}
      >
        {withWikiLinks(note.body)}
      </Markdown>
    </div>
  );
}

const FORMATS: { kind: FormatKind; icon: ReactNode; label: "notes.fmt.heading" | "notes.fmt.bold" | "notes.fmt.italic" | "notes.fmt.checklist" | "notes.fmt.code" | "notes.fmt.link"; keys?: string }[] = [
  { kind: "heading", icon: <TextH />, label: "notes.fmt.heading" },
  { kind: "bold", icon: <TextB />, label: "notes.fmt.bold", keys: "B" },
  { kind: "italic", icon: <TextItalic />, label: "notes.fmt.italic", keys: "I" },
  { kind: "checklist", icon: <CheckSquare />, label: "notes.fmt.checklist" },
  { kind: "code", icon: <Code />, label: "notes.fmt.code" },
  { kind: "link", icon: <BracketsSquare />, label: "notes.fmt.link" },
];

function FormatToolbar({ onFormat }: { onFormat: (kind: FormatKind) => void }) {
  const t = useT();
  return (
    <div role="toolbar" aria-label={t("notes.toolbar")} className="glass-soft -mt-1 mb-3 flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-xl p-1">
      {FORMATS.map((f) => (
        <Button
          key={f.kind}
          variant="ghost"
          size="icon-sm"
          aria-label={t(f.label)}
          title={f.keys ? `${t(f.label)} (⌘/Ctrl+${f.keys})` : t(f.label)}
          // Keep focus and the selection in the textarea while clicking.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onFormat(f.kind)}
        >
          {f.icon}
        </Button>
      ))}
    </div>
  );
}

function Editor({ note, onBack, onOpenTitle }: { note: Note; onBack: () => void; onOpenTitle: (title: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const notes = useStore((s) => s.notes);
  const { updateNote, deleteNote, restoreNote } = useStore.getState();
  const openNote = useUI((s) => s.openNote);
  const [mode, setMode] = useState<"write" | "read">(note.body ? "read" : "write");
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<[number, number] | null>(null);
  // Restores the caret once the formatted body has rendered.
  useLayoutEffect(() => {
    const el = bodyRef.current;
    const sel = pendingSelection.current;
    if (!el || !sel) return;
    pendingSelection.current = null;
    el.focus();
    el.setSelectionRange(sel[0], sel[1]);
  }, [note.body]);
  const format = (kind: FormatKind) => {
    const el = bodyRef.current;
    if (!el) return;
    const next = applyFormat({ text: el.value, start: el.selectionStart, end: el.selectionEnd }, kind);
    pendingSelection.current = [next.start, next.end];
    updateNote(note.id, { body: next.text });
  };
  const onBodyKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    const kind = ({ b: "bold", i: "italic" } as const)[e.key.toLowerCase() as "b" | "i"];
    if (!kind) return;
    e.preventDefault();
    format(kind);
  };
  const [tagDraft, setTagDraft] = useState("");
  const [drafts] = useState(() => createNoteDrafts(note, () => toast.error(t("notes.invalidUrl"))));
  const { title: titleDraft, url: urlDraft, urlError } = useSyncExternalStore(drafts.subscribe, drafts.getSnapshot, drafts.getSnapshot);
  useEffect(() => drafts.connect(), [drafts]);
  const backlinks = useMemo(() => backlinksOf(notes, note), [notes, note]);

  const addTags = () => {
    const tags = parseTags(tagDraft);
    if (tags.length) updateNote(note.id, { tags: [...new Set([...note.tags, ...tags])] });
    setTagDraft("");
  };

  return (
    <Card className="flex min-h-[60dvh] flex-col gap-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label={t("common.back")} className="lg:hidden">
          <ArrowLeft />
        </Button>
        <Segmented
          label={t("notes.mode")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "read", label: t("notes.read"), icon: <Eye /> },
            { value: "write", label: t("notes.write"), icon: <PencilSimple /> },
          ]}
        />
        <span className="ml-auto hidden text-xs text-fg-subtle sm:block">{formatRelativeTime(locale, note.updatedAt)}</span>
        <Button variant="ghost" size="icon-sm" aria-pressed={!!note.pinned} aria-label={note.pinned ? t("notes.unpin") : t("notes.pin")} onClick={() => updateNote(note.id, { pinned: !note.pinned })} className={cn("ml-auto sm:ml-0", note.pinned && "text-accent-text")}>
          <PushPin weight={note.pinned ? "fill" : "regular"} />
        </Button>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t("common.delete")}
          onClick={() => {
            deleteNote(note.id);
            openNote(null);
            toast(t("notes.deleted"), { action: { label: t("common.undo"), onClick: () => restoreNote(note) } });
          }}
        >
          <Trash />
        </Button>
      </div>

      <input
        value={titleDraft}
        onChange={(e) => drafts.setTitle(e.target.value)}
        onBlur={drafts.commitTitle}
        placeholder={t("notes.untitled")}
        aria-label={t("notes.titleField")}
        className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-fg-subtle"
      />

      {(mode === "write" || note.url) && (
        <div className="flex items-center gap-2">
          <LinkSimple className="size-4 shrink-0 text-fg-subtle" />
          {mode === "write" ? (
            <div className="min-w-0 flex-1">
              <Input type="url" inputMode="url" value={urlDraft} onChange={(e) => drafts.setUrl(e.target.value)} onBlur={drafts.commitUrl} placeholder={t("notes.urlPlaceholder")} aria-label={t("notes.urlPlaceholder")} aria-invalid={urlError} aria-describedby={urlError ? "bookmark-url-error" : undefined} className="h-9" />
              {urlError && <p id="bookmark-url-error" role="alert" className="mt-1 text-xs text-danger">{t("notes.invalidUrl")}</p>}
            </div>
          ) : (
            <a href={/^https?:/i.test(note.url!) ? note.url : undefined} target="_blank" rel="noreferrer noopener" className="flex min-w-0 items-center gap-1.5 text-sm text-accent-text hover:underline">
              <span className="truncate">{note.url}</span>
              <ArrowSquareOut className="size-3.5 shrink-0" />
            </a>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        {note.tags.map((tag) => (
          <button key={tag} type="button" onClick={() => updateNote(note.id, { tags: note.tags.filter((x) => x !== tag) })} title={t("notes.removeTag")} className="group/tag">
            <Badge className="group-hover/tag:bg-danger/10 group-hover/tag:text-danger">#{tag}</Badge>
          </button>
        ))}
        <input
          value={tagDraft}
          onChange={(e) => setTagDraft(e.target.value)}
          onBlur={addTags}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "," || e.key === " ") {
              e.preventDefault();
              addTags();
            }
          }}
          placeholder={t("notes.addTag")}
          aria-label={t("notes.addTag")}
          className="h-[22px] w-28 bg-transparent text-xs outline-none placeholder:text-fg-subtle"
        />
      </div>

      <div className="min-h-0 flex-1 border-t border-hairline pt-4">
        {mode === "write" ? (
          <>
            <FormatToolbar onFormat={format} />
            <Textarea
              ref={bodyRef}
              onKeyDown={onBodyKeyDown}
              value={note.body}
              onChange={(e) => updateNote(note.id, { body: e.target.value })}
              placeholder={t("notes.bodyPlaceholder")}
              aria-label={t("notes.bodyField")}
              className="h-full min-h-[40dvh] border-transparent bg-transparent px-0 py-0 font-mono text-[14px] leading-relaxed focus:border-transparent"
            />
          </>
        ) : (
          <NoteBody note={note} onOpenTitle={onOpenTitle} />
        )}
      </div>

      {backlinks.length > 0 && (
        <footer className="border-t border-hairline pt-3">
          <p className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">{t("notes.backlinks")}</p>
          <div className="flex flex-wrap gap-2">
            {backlinks.map((b) => (
              <button key={b.id} type="button" onClick={() => openNote(b.id)} className="glass-soft flex h-8 items-center gap-2 rounded-xl px-3 text-[13px] font-medium hover:bg-fill">
                <FileText className="size-3.5 text-fg-subtle" />
                {b.title || t("notes.untitled")}
              </button>
            ))}
          </div>
        </footer>
      )}
    </Card>
  );
}

export function NotesView() {
  const t = useT();
  const locale = useLocale();
  const notes = useStore((s) => s.notes);
  const { addNote } = useStore.getState();
  const noteId = useUI((s) => s.noteId);
  const openNote = useUI((s) => s.openNote);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState<string | null>(null);

  const tags = useMemo(() => allTags(notes), [notes]);
  const activeTag = tag && tags.some((x) => x.tag === tag) ? tag : null;
  const list = useMemo(() => {
    const filtered = activeTag ? notes.filter((n) => n.tags.includes(activeTag)) : notes;
    if (query.trim()) return searchNotes(filtered, query);
    return [...filtered].sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned) || b.updatedAt.localeCompare(a.updatedAt));
  }, [notes, query, activeTag]);
  const selected = notes.find((n) => n.id === noteId);
  const [view, setView] = useState<"list" | "graph">("list");
  // Opening a note from anywhere (graph node, search, Cmd+K) shows it in the editor.
  const [shownNoteId, setShownNoteId] = useState(noteId);
  if (noteId !== shownNoteId) {
    setShownNoteId(noteId);
    if (noteId) setView("list");
  }

  const create = (title = "") => openNote(addNote({ title, tags: activeTag ? [activeTag] : [] }).id);
  const openTitle = (title: string) => {
    const hit = findNoteByTitle(notes, title);
    if (hit) openNote(hit.id);
    else create(title);
  };

  const preview = (n: Note): ReactNode => n.body.replace(/\[\[([^\]]+)\]\]/g, "$1").replace(/[#>*`_]|- \[.\]/g, "").trim() || n.url || t("notes.emptyBody");

  return (
    <Page
      wide
      title={t("nav.notes")}
      subtitle={t("notes.count", { n: notes.length })}
      actions={
        <div className="flex items-center gap-2">
          <Segmented
            label={t("notes.graphTitle")}
            value={view}
            onChange={setView}
            options={[
              { value: "list", label: <span className="max-sm:sr-only">{t("notes.viewNotes")}</span>, icon: <ListBullets /> },
              { value: "graph", label: <span className="max-sm:sr-only">{t("notes.viewGraph")}</span>, icon: <Graph /> },
            ]}
          />
          <Button variant="primary" aria-label={t("notes.new")} onClick={() => create()}>
            <Plus />
            <span className="hidden sm:inline">{t("notes.new")}</span>
          </Button>
        </div>
      }
    >
      {view === "graph" ? (
        <NoteGraph
          notes={notes}
          selectedId={noteId}
          onOpen={(id) => {
            openNote(id);
            setView("list");
          }}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className={cn("flex min-w-0 flex-col gap-3", selected && "hidden lg:flex")}>
            <div className="relative">
              <MagnifyingGlass className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-fg-subtle" />
              <Input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("notes.search")} aria-label={t("notes.search")} className="glass h-11 pl-10" />
            </div>
            {tags.length > 0 && (
              <div className="scrollbar-none -mx-4 flex gap-1.5 overflow-x-auto px-4 lg:mx-0 lg:flex-wrap lg:px-0">
                {tags.map((x) => (
                  <button
                    key={x.tag}
                    type="button"
                    aria-pressed={activeTag === x.tag}
                    onClick={() => setTag(activeTag === x.tag ? null : x.tag)}
                    className={cn("h-7 shrink-0 rounded-full border px-2.5 text-xs font-medium", activeTag === x.tag ? "border-transparent bg-accent-soft text-accent-text" : "border-hairline text-fg-muted hover:bg-fill")}
                  >
                    #{x.tag} <span className="tabular opacity-60">{x.count}</span>
                  </button>
                ))}
              </div>
            )}
            <Card className="p-2">
              {list.length === 0 ? (
                <EmptyState
                  icon={<Notebook />}
                  title={query || activeTag ? t("notes.noResults") : t("notes.empty")}
                  hint={query || activeTag ? undefined : t("notes.emptyHint")}
                  action={
                    <Button size="sm" onClick={() => create(query.trim())}>
                      <Plus />
                      {query.trim() ? t("notes.createNamed", { title: query.trim() }) : t("notes.new")}
                    </Button>
                  }
                />
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {list.map((n) => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => openNote(n.id)}
                        aria-current={n.id === noteId ? "true" : undefined}
                        className={cn("flex w-full flex-col gap-1 rounded-2xl px-3.5 py-3 text-left transition-colors", n.id === noteId ? "bg-fill-strong" : "hover:bg-fill")}
                      >
                        <span className="flex items-center gap-2">
                          {n.url && <BookmarkSimple className="size-3.5 shrink-0 text-accent-text" />}
                          <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{n.title || t("notes.untitled")}</span>
                          {n.pinned && <PushPin className="size-3.5 shrink-0 text-fg-subtle" weight="fill" />}
                        </span>
                        <span className="line-clamp-2 text-[13px] leading-snug text-fg-muted">{preview(n)}</span>
                        <span className="flex items-center gap-2 text-[11.5px] text-fg-subtle">
                          {formatRelativeTime(locale, n.updatedAt)}
                          {n.tags.slice(0, 3).map((x) => (
                            <span key={x}>#{x}</span>
                          ))}
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </div>

          <div className={cn("min-w-0", !selected && "hidden lg:block")}>
            {selected ? (
              <Editor key={selected.id} note={selected} onBack={() => openNote(null)} onOpenTitle={openTitle} />
            ) : (
              <Card className="grid min-h-[60dvh] place-items-center">
                <EmptyState icon={<FileText />} title={t("notes.pick")} hint={t("notes.pickHint")} />
              </Card>
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
