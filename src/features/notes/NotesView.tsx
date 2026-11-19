"use client";

import { ArrowLeft, Bookmark, ExternalLink, Eye, FileText, Link2, NotebookPen, Pencil, Pin, Plus, Search, Trash2 } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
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
import { normalizeBookmarkUrl } from "@/lib/bookmarks";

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

function Editor({ note, onBack, onOpenTitle }: { note: Note; onBack: () => void; onOpenTitle: (title: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const notes = useStore((s) => s.notes);
  const { updateNote, deleteNote, restoreNote } = useStore.getState();
  const openNote = useUI((s) => s.openNote);
  const [mode, setMode] = useState<"write" | "read">(note.body ? "read" : "write");
  const [tagDraft, setTagDraft] = useState("");
  const [titleDraft, setTitleDraft] = useState(note.title);
  const [urlDraft, setUrlDraft] = useState(note.url ?? "");
  const [urlError, setUrlError] = useState(false);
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
            { value: "write", label: t("notes.write"), icon: <Pencil /> },
          ]}
        />
        <span className="ml-auto hidden text-xs text-fg-subtle sm:block">{formatRelativeTime(locale, note.updatedAt)}</span>
        <Button variant="ghost" size="icon-sm" aria-pressed={!!note.pinned} aria-label={note.pinned ? t("notes.unpin") : t("notes.pin")} onClick={() => updateNote(note.id, { pinned: !note.pinned })} className={cn("ml-auto sm:ml-0", note.pinned && "text-accent-text")}>
          <Pin fill={note.pinned ? "currentColor" : "none"} />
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
          <Trash2 />
        </Button>
      </div>

      <input
        value={titleDraft}
        onChange={(e) => setTitleDraft(e.target.value)}
        onBlur={() => { if (titleDraft !== note.title) updateNote(note.id, { title: titleDraft }); }}
        placeholder={t("notes.untitled")}
        aria-label={t("notes.titleField")}
        className="w-full bg-transparent text-2xl font-semibold tracking-tight outline-none placeholder:text-fg-subtle"
      />

      {(mode === "write" || note.url) && (
        <div className="flex items-center gap-2">
          <Link2 className="size-4 shrink-0 text-fg-subtle" />
          {mode === "write" ? (
            <div className="min-w-0 flex-1">
              <Input type="url" inputMode="url" value={urlDraft} onChange={(e) => { setUrlDraft(e.target.value); setUrlError(false); }} onBlur={() => {
                try {
                  const url = normalizeBookmarkUrl(urlDraft);
                  updateNote(note.id, { url });
                  setUrlDraft(url ?? "");
                  setUrlError(false);
                } catch { setUrlError(true); toast.error(t("notes.invalidUrl")); }
              }} placeholder={t("notes.urlPlaceholder")} aria-label={t("notes.urlPlaceholder")} aria-invalid={urlError} aria-describedby={urlError ? "bookmark-url-error" : undefined} className="h-9" />
              {urlError && <p id="bookmark-url-error" role="alert" className="mt-1 text-xs text-danger">{t("notes.invalidUrl")}</p>}
            </div>
          ) : (
            <a href={/^https?:/i.test(note.url!) ? note.url : undefined} target="_blank" rel="noreferrer noopener" className="flex min-w-0 items-center gap-1.5 text-sm text-accent-text hover:underline">
              <span className="truncate">{note.url}</span>
              <ExternalLink className="size-3.5 shrink-0" />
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
          <Textarea
            value={note.body}
            onChange={(e) => updateNote(note.id, { body: e.target.value })}
            placeholder={t("notes.bodyPlaceholder")}
            aria-label={t("notes.bodyField")}
            className="h-full min-h-[40dvh] border-transparent bg-transparent px-0 py-0 font-mono text-[14px] leading-relaxed focus:border-transparent"
          />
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
        <Button variant="primary" onClick={() => create()}>
          <Plus />
          <span className="hidden sm:inline">{t("notes.new")}</span>
        </Button>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[340px_minmax(0,1fr)]">
        <div className={cn("flex min-w-0 flex-col gap-3", selected && "hidden lg:flex")}>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 z-10 size-4 -translate-y-1/2 text-fg-subtle" />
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
                icon={<NotebookPen />}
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
                        {n.url && <Bookmark className="size-3.5 shrink-0 text-accent-text" />}
                        <span className="min-w-0 flex-1 truncate text-[14.5px] font-medium">{n.title || t("notes.untitled")}</span>
                        {n.pinned && <Pin className="size-3.5 shrink-0 text-fg-subtle" fill="currentColor" />}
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
    </Page>
  );
}
