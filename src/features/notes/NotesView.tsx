"use client";

import { ArrowLeft, ArrowSquareOut, BookmarkSimple, BracketsSquare, ChartLineUp, CheckSquare, Code, Eye, FileMd, FileText, Graph, LinkSimple, ListBullets, Notebook, PencilSimple, Plus, PushPin, Rocket, Stack, Sun, TextB, TextH, TextItalic, Trash, UsersThree } from "@/components/icons";
import { ClientLink } from "@/features/clients/ClientLink";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent, type ReactNode } from "react";
import Markdown from "react-markdown";
import Link from "next/link";
import remarkGfm from "remark-gfm";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { Menu, MenuContent, MenuItem, MenuLabel, MenuSeparator, MenuTrigger } from "@/components/ui/overlays";
import { Badge, Button, Card, Input, Segmented, Textarea } from "@/components/ui/primitives";
import { mentionedClients } from "@/lib/clients";
import { allTags, backlinksOf, findNoteByTitle, parseTags } from "@/lib/domain";
import { formatRelativeTime } from "@/lib/format";
import { useMediaQuery, useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import { isReviewTag, nextMonday } from "@/features/today/reflection";
import type { Note } from "@/lib/types";
import { useUI } from "@/lib/ui";
import { cn } from "@/lib/utils";
import { withWikiLinks } from "@/lib/wiki";
import { caretPosition } from "./caret";
import { createNoteDrafts } from "./drafts";
import { downloadNoteFile, noteFileName, notesArchive, noteToMarkdown } from "./export";
import { applyFormat, type FormatKind } from "./format";
import { NoteGraph } from "./NoteGraph";
import { NoteLibrary } from "./NoteLibrary";
import { NoteDesk } from "./NoteDesk";
import { browseNotes, defaultLibrary, reviseLibrary } from "./library";
import "./notes-folio.css";
import { fromTemplate, TEMPLATE_IDS, type TemplateId } from "./templates";
import { insertWikiLink, staysDismissed, suggestLinks, wikiQueryAt, type WikiQuery } from "./wikilink";

const WIKI_HREF = "#note:";
/** Width of the `[[` suggestions popover, in pixels; it is kept inside the editor. */
const SUGGEST_WIDTH = 264;
const SUGGEST_ROOM = 280;

const TEMPLATE_ICONS: Record<TemplateId, ReactNode> = {
  daily: <Sun />,
  meeting: <UsersThree />,
  project: <Rocket />,
  trade: <ChartLineUp />,
};

interface WikiPopover {
  from: number;
  query: string;
  top: number;
  left: number;
  above: boolean;
  active: number;
}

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

function Editor({ note, startWriting, onBack, onOpenTitle }: { note: Note; startWriting?: boolean; onBack: () => void; onOpenTitle: (title: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const notes = useStore((s) => s.notes);
  const { updateNote, deleteNote, restoreNote } = useStore.getState();
  const openNote = useUI((s) => s.openNote);
  const [mode, setMode] = useState<"write" | "read">(note.body && !startWriting ? "read" : "write");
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
  const [wiki, setWiki] = useState<WikiPopover | null>(null);
  // Set by Escape, then follows the typing: the popover stays closed until the query is shortened or another `[[` starts.
  const dismissedWiki = useRef<WikiQuery | null>(null);
  const suggestions = useMemo(() => (wiki ? suggestLinks(notes, wiki.query, note.id) : []), [notes, wiki, note.id]);
  const activeSuggestion = wiki && suggestions.length > 0 ? Math.min(wiki.active, suggestions.length - 1) : -1;
  const syncWiki = (el: HTMLTextAreaElement) => {
    const found = el.selectionStart === el.selectionEnd ? wikiQueryAt(el.value, el.selectionStart) : null;
    const closed = staysDismissed(dismissedWiki.current, found);
    dismissedWiki.current = closed ? found : null;
    if (!found || closed) {
      setWiki(null);
      return;
    }
    // Anchored to the `[[`, so the popover stays put while the title is typed.
    const caret = caretPosition(el, found.from);
    const viewport = window.visualViewport?.height ?? window.innerHeight;
    const above = el.getBoundingClientRect().top + caret.top + caret.lineHeight + SUGGEST_ROOM > viewport && caret.top > SUGGEST_ROOM / 2;
    const top = el.offsetTop + caret.top + (above ? -6 : caret.lineHeight + 6);
    const left = Math.max(0, Math.min(el.offsetLeft + caret.left, el.offsetLeft + el.clientWidth - SUGGEST_WIDTH));
    setWiki((prev) => ({ ...found, top, left, above, active: prev && prev.from === found.from && prev.query === found.query ? prev.active : 0 }));
  };
  const pickSuggestion = (title: string) => {
    const el = bodyRef.current;
    if (!el || !wiki) return;
    const next = insertWikiLink(el.value, wiki, el.selectionStart, title);
    pendingSelection.current = [next.start, next.end];
    setWiki(null);
    updateNote(note.id, { body: next.text });
  };
  const onBodyKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (wiki && activeSuggestion !== -1 && !e.nativeEvent.isComposing) {
      const move = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
      if (move) {
        e.preventDefault();
        setWiki({ ...wiki, active: (activeSuggestion + move + suggestions.length) % suggestions.length });
        return;
      }
      if (e.key === "Enter" || e.key === "Tab") {
        e.preventDefault();
        pickSuggestion(suggestions[activeSuggestion].title);
        return;
      }
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        dismissedWiki.current = { from: wiki.from, query: wiki.query };
        setWiki(null);
        return;
      }
    }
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
  const people = useStore((s) => s.people);
  const jobs = useStore((s) => s.jobs);
  const offers = useStore((s) => s.offers);
  const invoices = useStore((s) => s.invoices);
  const clients = useMemo(() => mentionedClients({ people, jobs, offers, invoices }, note.body), [people, jobs, offers, invoices, note.body]);

  const exportMarkdown = () => {
    drafts.commitTitle();
    const current = useStore.getState().notes.find((n) => n.id === note.id) ?? note;
    const name = noteFileName(current, t("notes.untitled"));
    downloadNoteFile(name, new Blob([noteToMarkdown(current)], { type: "text/markdown;charset=utf-8" }));
    toast.success(t("notes.exported"), { description: name });
  };

  const addTags = () => {
    const tags = parseTags(tagDraft);
    if (tags.length) updateNote(note.id, { tags: [...new Set([...note.tags, ...tags])] });
    setTagDraft("");
  };

  return (
    <Card className="note-editor flex min-h-[65dvh] flex-col gap-5">
      <div className="folio-editor-bar">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label={t("common.back")} title={t("common.back")}>
          <ArrowLeft />
        </Button>
        <Segmented
          className="folio-modes"
          label={t("notes.mode")}
          value={mode}
          onChange={setMode}
          options={[
            { value: "read", label: t("notes.read"), icon: <Eye /> },
            { value: "write", label: t("notes.write"), icon: <PencilSimple /> },
          ]}
        />
        <div className="folio-tools">
          <time dateTime={note.updatedAt}>{formatRelativeTime(locale, note.updatedAt)}</time>
          <Link href={`/assistant?note=${encodeURIComponent(note.id)}`} onClick={() => drafts.commitTitle()} aria-label={t("notes.askAssistant")} title={t("notes.askAssistant")} className="grid size-8 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-fill hover:text-fg">
            <Notebook aria-hidden className="size-4" />
          </Link>
          <Button variant="ghost" size="icon-sm" aria-label={t("notes.export")} title={t("notes.export")} onClick={exportMarkdown}>
            <FileMd />
          </Button>
          <Button variant="ghost" size="icon-sm" title={note.pinned ? t("notes.unpin") : t("notes.pin")} aria-pressed={!!note.pinned} aria-label={note.pinned ? t("notes.unpin") : t("notes.pin")} onClick={() => updateNote(note.id, { pinned: !note.pinned })} className={cn(note.pinned && "text-accent-text")}>
            <PushPin weight={note.pinned ? "fill" : "regular"} />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t("common.delete")} title={t("common.delete")}
            onClick={() => {
              deleteNote(note.id);
              openNote(null);
              toast(t("notes.deleted"), { action: { label: t("common.undo"), onClick: () => restoreNote(note) } });
            }}
          >
            <Trash />
          </Button>
        </div>
      </div>
      {note.tags.some(isReviewTag) && (
        <Button className="self-start" size="sm" onClick={() => useUI.getState().openCapture("task", nextMonday(today))}>
          <Plus />{t("today.reflectionAction")}
        </Button>
      )}

      <input
        value={titleDraft}
        onChange={(e) => drafts.setTitle(e.target.value)}
        onBlur={drafts.commitTitle}
        placeholder={t("notes.untitled")}
        aria-label={t("notes.titleField")}
        data-note-title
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
          <button key={tag} type="button" onClick={() => updateNote(note.id, { tags: note.tags.filter((x) => x !== tag) })} title={t("notes.removeTag")} className="folio-tag group/tag">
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
            <div className="relative">
              <Textarea
                ref={bodyRef}
                onKeyDown={onBodyKeyDown}
                value={note.body}
                onChange={(e) => {
                  updateNote(note.id, { body: e.target.value });
                  syncWiki(e.target);
                }}
                onSelect={(e) => syncWiki(e.currentTarget)}
                onBlur={() => setWiki(null)}
                placeholder={t("notes.bodyPlaceholder")}
                aria-label={t("notes.bodyField")}
                aria-autocomplete="list"
                aria-controls={activeSuggestion !== -1 ? "wikilink-suggestions" : undefined}
                aria-activedescendant={activeSuggestion !== -1 ? `wikilink-option-${activeSuggestion}` : undefined}
                className="h-full min-h-[40dvh] border-transparent bg-transparent px-0 py-0 font-mono text-[14px] leading-relaxed focus:border-transparent"
              />
              {wiki && activeSuggestion !== -1 && (
                <ul
                  id="wikilink-suggestions"
                  role="listbox"
                  aria-label={t("notes.linkSuggestions")}
                  style={{ top: wiki.top, left: wiki.left, width: SUGGEST_WIDTH }}
                  className={cn("glass-strong pop-in absolute z-20 max-w-full rounded-2xl p-1.5 !shadow-(--shadow-float)", wiki.above && "-translate-y-full")}
                >
                  {suggestions.map((n, i) => (
                    <li
                      key={n.id}
                      id={`wikilink-option-${i}`}
                      role="option"
                      aria-selected={i === activeSuggestion}
                      // Keep focus and the caret in the textarea while picking.
                      onPointerDown={(e) => e.preventDefault()}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseMove={() => i !== activeSuggestion && setWiki({ ...wiki, active: i })}
                      onClick={() => pickSuggestion(n.title)}
                      className={cn("flex h-9 cursor-pointer items-center gap-2.5 rounded-[10px] px-2.5 text-sm select-none", i === activeSuggestion && "bg-accent-soft text-accent-text")}
                    >
                      {n.url ? <BookmarkSimple className="size-4 shrink-0 opacity-70" /> : <FileText className="size-4 shrink-0 opacity-70" />}
                      <span className="truncate">{n.title.trim()}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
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
      {clients.length > 0 && (
        <footer className="border-t border-hairline pt-3" data-testid="note-clients">
          <p className="mb-2 text-xs font-semibold tracking-wide text-fg-subtle uppercase">{t("clients.inNote")}</p>
          <div className="flex flex-wrap gap-2">
            {clients.map((name) => <ClientLink key={name} name={name} className="glass-soft h-8 rounded-xl px-3 text-[13px] font-medium" />)}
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
  const today = useToday();
  const { addNote } = useStore.getState();
  const noteId = useUI((s) => s.noteId);
  const openNote = useUI((s) => s.openNote);
  const phone = useMediaQuery("(width < 40rem)");
  const [filters, setFilters] = useState(defaultLibrary);
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const id = params.get("note");
    if (!id || !useStore.getState().notes.some((note) => note.id === id)) return;
    const { openNote, startNote } = useUI.getState();
    if (params.has("edit")) startNote(id);
    else openNote(id);

    // Only linked visits track the selection. Replace the current history entry
    // and don't carry the original template's edit request to another note.
    return useUI.subscribe(({ noteId }, previous) => {
      if (noteId === previous.noteId || window.location.pathname !== "/notes") return;
      const url = new URL(window.location.href);
      const fragment = new URLSearchParams(url.hash.slice(1));
      fragment.delete("edit");
      if (noteId) fragment.set("note", noteId);
      else fragment.delete("note");
      url.hash = fragment.toString();
      window.history.replaceState(null, "", url);
    });
  }, []);

  const tags = useMemo(() => allTags(notes), [notes]);
  const viewState = useMemo(() => filters.tag && !tags.some((x) => x.tag === filters.tag)
    ? { ...filters, tag: null } : filters, [tags, filters]);
  const activeTag = viewState.tag;
  const { rows, counts, spotlight } = useMemo(() => browseNotes(notes, viewState, locale), [notes, viewState, locale]);
  const selected = notes.find((n) => n.id === noteId);
  const [view, setView] = useState<"list" | "graph">("list");
  // Opening a note from anywhere (graph node, search, Cmd+K) shows it in the editor.
  const [shownNoteId, setShownNoteId] = useState(noteId);
  if (noteId !== shownNoteId) {
    setShownNoteId(noteId);
    if (noteId) setView("list");
  }

  // A note started from a template opens ready to fill in instead of in preview.
  const draftingId = useUI((s) => s.draftingNoteId);
  // An explicit choice on this desk overrides a template's draft hint for this visit only.
  const [entryIntent, setEntryIntent] = useState<{ id: string; edit: boolean }>();
  const showEntry = (id: string, edit = false) => {
    setEntryIntent({ id, edit });
    openNote(id);
    requestAnimationFrame(() => {
      const field = document.querySelector<HTMLInputElement>("[data-note-title]");
      // Keep phone keyboards closed on preview; the Back button is the first control.
      if (edit) field?.focus();
      else document.querySelector<HTMLButtonElement>(".folio-editor-bar > button")?.focus();
    });
  };
  const create = (title = "") => showEntry(addNote({ title, tags: activeTag ? [activeTag] : [] }).id, true);
  const createFromTemplate = (id: TemplateId) => {
    const result = fromTemplate(notes, id, locale, today);
    if ("existing" in result) return openNote(result.existing.id);
    const created = addNote({ ...result.draft, tags: [...new Set([...result.draft.tags, ...(activeTag ? [activeTag] : [])])] });
    useUI.getState().startNote(created.id);
  };
  // The menu hands focus back to its button when it closes. After it created a note, focus goes to the note's title
  // instead, unless the user is already somewhere else (the hand-back runs a moment after the menu is gone).
  const createdFromMenu = useRef(false);
  const fromMenu = (action: () => void) => () => {
    createdFromMenu.current = true;
    action();
  };
  const templateItems = TEMPLATE_IDS.map((id) => ({ id, icon: TEMPLATE_ICONS[id], label: t(`notes.template.${id}`) }));
  const openTitle = (title: string) => {
    const hit = findNoteByTitle(notes, title);
    if (hit) openNote(hit.id);
    else create(title);
  };

  const returnToIndex = () => {
    setEntryIntent(undefined);
    openNote(null);
    requestAnimationFrame(() => {
      const row = document.getElementById("folio-entry-" + noteId);
      (row ?? document.querySelector<HTMLInputElement>(".notes-library input[type=search]"))?.focus();
    });
  };

  // Render each action once: on a phone the new-note button belongs beside search.
  const newNote = (
    <Button
      variant="primary"
      size={phone ? "icon" : "md"}
      className={phone ? "size-11" : undefined}
      aria-label={t("notes.new")}
      onClick={() => create()}
    >
      <Plus aria-hidden weight={phone ? "bold" : "regular"} />
      {!phone && t("notes.new")}
    </Button>
  );

  const switcher = (
    <Segmented
      label={t("notes.graphTitle")}
      value={view}
      onChange={setView}
      options={[
        { value: "list", label: t("notes.viewNotes"), icon: <ListBullets /> },
        { value: "graph", label: t("notes.viewGraph"), icon: <Graph /> },
      ]}
      className="max-sm:w-full"
    />
  );

  const renderTemplateMenu = () => (
    <Menu>
      <MenuTrigger asChild>
        <Button size="icon" aria-label={t("notes.newFromTemplate")} title={t("notes.newFromTemplate")}>
          <Stack />
        </Button>
      </MenuTrigger>
      <MenuContent
        align="end"
        onCloseAutoFocus={(e) => {
          if (!createdFromMenu.current) return;
          createdFromMenu.current = false;
          e.preventDefault();
          if (!document.activeElement || document.activeElement === document.body) document.querySelector<HTMLInputElement>("[data-note-title]")?.focus();
        }}
      >
        <MenuLabel>{t("notes.newFromTemplate")}</MenuLabel>
        {templateItems.map((x) => (
          <MenuItem key={x.id} onSelect={fromMenu(() => createFromTemplate(x.id))}>
            {x.icon}
            {x.label}
          </MenuItem>
        ))}
        <MenuSeparator />
        <MenuItem onSelect={fromMenu(() => create())}>
          <FileText />
          {t("notes.blank")}
        </MenuItem>
        <MenuItem disabled={notes.length === 0} onSelect={() => {
          const zip = notesArchive(useStore.getState().notes, locale, t("notes.untitled"));
          downloadNoteFile(`personal-os-notes-${today}.zip`, new Blob([zip], { type: "application/zip" }));
        }}>
          <FileMd />
          {t("notes.exportAll")}
        </MenuItem>
      </MenuContent>
    </Menu>
  );

  return (
    <Page
      wide
      className="notes-folio"
      hideCaptureOnMobile
      hideActionsOnMobile
      mobileActions={phone && renderTemplateMenu()}
      title={t("nav.notes")}
      subtitle={t("notes.count", { n: notes.length })}
      actions={!phone && (
        <>
          {switcher}
          {renderTemplateMenu()}
          {newNote}
        </>
      )}
    >
      {/* On a phone the switch gets its own row so the page title keeps its width. */}
      {phone && <div className="mb-3">{switcher}</div>}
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
        <div className="folio-workspace">
          <div className={cn("min-w-0", selected && "hidden lg:block")}>
            <NoteLibrary
              quickCreate={phone && newNote}
              rows={rows}
              counts={counts}
              tags={tags}
              activeId={noteId}
              view={viewState}
              onChange={(change) => setFilters(reviseLibrary(viewState, change))}
              onOpen={showEntry}
              onCreate={create}
            />
          </div>
          <div className={cn("min-w-0", !selected && "hidden lg:block")}>
            {selected ? (
              <Editor
                key={selected.id}
                note={selected}
                startWriting={entryIntent?.id === selected.id ? entryIntent.edit : selected.id === draftingId}
                onBack={returnToIndex}
                onOpenTitle={openTitle}
              />
            ) : (
              <NoteDesk
                note={spotlight}
                view={viewState}
                empty={notes.length === 0}
                onOpen={showEntry}
                onEdit={(id) => showEntry(id, true)}
                onCreate={() => create()}
                templates={templateItems}
                onTemplate={createFromTemplate}
              />
            )}
          </div>
        </div>
      )}
    </Page>
  );
}
