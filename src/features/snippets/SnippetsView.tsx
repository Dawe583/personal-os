"use client";

import { AnimatePresence, LayoutGroup, motion } from "motion/react";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { ChatTeardropText, Check, Code, Copy, Hash, MagnifyingGlass, PencilSimple, Plus, PushPin, Sparkle, TerminalWindow, TextAlignLeft, Trash, X } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Dialog, Switch } from "@/components/ui/overlays";
import { AnimatedNumber, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Kbd, Segmented, Stagger, Textarea } from "@/components/ui/primitives";
import { formatRelativeTime } from "@/lib/format";
import { isTypingTarget, useMediaQuery } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { bodyParts, copyText, guessKind, MAX_SNIPPET_BODY, missingValues, normalizeTags, placeholders, searchSnippets, snippetTags, SNIPPET_KINDS, type Snippet, type SnippetKind } from "@/lib/snippets";
import { useStore } from "@/lib/store";
import { cn, writeClipboard } from "@/lib/utils";

const KIND_ICON: Record<SnippetKind, ReactNode> = { command: <TerminalWindow />, code: <Code />, prompt: <ChatTeardropText />, text: <TextAlignLeft /> };
const KIND_COLOR: Record<SnippetKind, string> = { command: "#30d158", code: "#0a84ff", prompt: "#bf5af2", text: "#ff9f0a" };

function KindTile({ kind, className }: { kind: SnippetKind; className?: string }) {
  const color = KIND_COLOR[kind];
  return <span aria-hidden className={cn("grid size-9 shrink-0 place-items-center rounded-xl [&_svg]:size-[18px]", className)} style={{ color, background: `color-mix(in oklab, ${color} 16%, transparent)` }}>{KIND_ICON[kind]}</span>;
}

function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim().toLocaleLowerCase();
  const i = q ? text.toLocaleLowerCase().indexOf(q) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="rounded-[4px] bg-accent/25 px-0.5 text-fg">{text.slice(i, i + q.length)}</mark>{text.slice(i + q.length)}</>;
}

/** Body with placeholders shown as chips, monospace for commands and code. */
function Body({ s, values, className }: { s: Snippet; values?: Record<string, string>; className?: string }) {
  const mono = s.kind === "command" || s.kind === "code";
  const lines = s.body.split("\n").length;
  const fallbacks = new Map(placeholders(s.body).map((p) => [p.name, p.fallback]));
  const valueOf = (name: string) => (values && Object.hasOwn(values, name) ? values[name] : "");
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border border-hairline bg-fill/70", className)}>
      <pre className={cn("max-h-[420px] overflow-auto p-4 text-[13px] leading-relaxed whitespace-pre-wrap wrap-anywhere", mono ? "font-mono" : "font-sans", mono && lines > 1 && "pl-11")} data-testid="snippet-body">
        {mono && lines > 1 && <span aria-hidden className="pointer-events-none absolute top-4 left-0 w-8 text-right font-mono text-[11px] leading-[1.625rem] text-fg-subtle select-none">{Array.from({ length: lines }, (_, i) => <span key={i} className="block">{i + 1}</span>)}</span>}
        {s.kind === "command" && <span aria-hidden className="mr-2 text-fg-subtle select-none">$</span>}
        {bodyParts(s.body).map((p, i) => "text" in p ? <span key={i}>{p.text}</span> : (
          <span key={i} className={cn("mx-px rounded-md px-1 py-px font-sans text-[12px] font-medium", valueOf(p.name) ? "bg-success/15 text-success" : "bg-accent/15 text-accent-text")}>{valueOf(p.name) || fallbacks.get(p.name) || p.name}</span>
        ))}
      </pre>
    </div>
  );
}

function Editor({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (open: boolean) => void; initial?: Snippet }) {
  const t = useT();
  const saveSnippet = useStore((s) => s.saveSnippet);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [body, setBody] = useState(initial?.body ?? "");
  const [kind, setKind] = useState<SnippetKind>(initial?.kind ?? "text");
  const [kindTouched, setKindTouched] = useState(!!initial);
  const [language, setLanguage] = useState(initial?.language ?? "");
  const [tags, setTags] = useState(initial?.tags.join(" ") ?? "");
  const [pinned, setPinned] = useState(initial?.pinned ?? false);
  const found = useMemo(() => placeholders(body), [body]);
  const tagList = normalizeTags(tags);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    const saved = saveSnippet({ id: initial?.id, title, body, kind, ...(kind === "code" && language.trim() ? { language: language.trim().toLowerCase() } : {}), tags: tagList, pinned });
    if (!saved) { toast.error(t("snip.invalid")); return; }
    toast.success(t(initial ? "snip.updated" : "snip.created"));
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange} title={t(initial ? "snip.edit" : "snip.new")} description={t("snip.editorHint")} className="sm:max-w-2xl">
      <form onSubmit={submit} className="space-y-4" data-testid="snippet-editor">
        <Field label={t("snip.title")}><Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("snip.titlePlaceholder")} maxLength={120} autoFocus /></Field>
        <div className="flex flex-wrap items-center gap-2">
          <Segmented label={t("snip.kind")} value={kind} onChange={(k) => { setKind(k); setKindTouched(true); }} options={SNIPPET_KINDS.map((k) => ({ value: k, label: t(`snip.kind.${k}`), icon: KIND_ICON[k] }))} />
          {!kindTouched && body.trim() && <span className="text-xs text-fg-subtle">{t("snip.autoKind")}</span>}
        </div>
        <Field label={t("snip.body")}>
          <Textarea value={body} onChange={(e) => { setBody(e.target.value); if (!kindTouched) setKind(guessKind(e.target.value)); }} rows={8} maxLength={MAX_SNIPPET_BODY} spellCheck={kind === "text" || kind === "prompt"} placeholder={t("snip.bodyPlaceholder")} className={cn(kind !== "text" && kind !== "prompt" && "font-mono text-[13px]")} />
        </Field>
        <AnimatePresence initial={false}>
          {found.length > 0 && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} className="flex flex-wrap items-center gap-1.5 text-xs text-fg-muted">
              <Sparkle />{t("snip.foundPlaceholders")}
              {found.map((p) => <Badge key={p.name} className="bg-accent/15 text-accent-text">{p.name}{p.fallback ? ` = ${p.fallback}` : ""}</Badge>)}
            </motion.div>
          )}
        </AnimatePresence>
        <p className="text-xs text-fg-subtle">{t("snip.placeholderHelp")}</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("snip.tags")}><Input value={tags} onChange={(e) => setTags(e.target.value)} placeholder="git docker ai" /></Field>
          {kind === "code" && <Field label={t("snip.language")}><Input value={language} onChange={(e) => setLanguage(e.target.value)} placeholder="ts" maxLength={20} /></Field>}
        </div>
        {tagList.length > 0 && <div className="flex flex-wrap gap-1.5">{tagList.map((tag) => <Badge key={tag}><Hash />{tag}</Badge>)}</div>}
        <label className="flex items-center justify-between gap-3 rounded-2xl bg-fill px-4 py-3 text-sm">
          <span className="flex items-center gap-2"><PushPin className="size-4 text-fg-muted" />{t("snip.pin")}</span>
          <Switch checked={pinned} onCheckedChange={setPinned} aria-label={t("snip.pin")} />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="glass" onPress={() => onOpenChange(false)}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit" isDisabled={!title.trim() || !body.trim()}><Check />{t("common.save")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Detail({ s, values, onValues, onEdit, focusFill }: { s: Snippet; values: Record<string, string>; onValues: (v: Record<string, string>) => void; onEdit: () => void; focusFill?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const saveSnippet = useStore((st) => st.saveSnippet);
  const deleteSnippet = useStore((st) => st.deleteSnippet);
  const restoreSnippet = useStore((st) => st.restoreSnippet);
  const markUsed = useStore((st) => st.useSnippet);
  const fields = useMemo(() => placeholders(s.body), [s.body]);
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    const missing = missingValues(s.body, values)[0];
    if (missing) {
      toast(t("snip.fillFirst"));
      document.querySelector<HTMLElement>(`[data-fill="${CSS.escape(missing)}"]`)?.focus();
      return;
    }
    if (!(await writeClipboard(copyText(s, values)))) { toast.error(t("snip.copyFailed")); return; }
    markUsed(s.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
    toast.success(t("snip.copied"));
  };
  const remove = () => {
    deleteSnippet(s.id);
    toast(t("snip.deleted"), { action: { label: t("common.undo"), onClick: () => restoreSnippet(s) } });
  };
  const togglePin = () => saveSnippet({ id: s.id, title: s.title, kind: s.kind, body: s.body, tags: s.tags, pinned: !s.pinned, ...(s.language ? { language: s.language } : {}) });

  return (
    <div className="space-y-6" data-testid="snippet-detail">
      <div className="flex items-start gap-3">
        <KindTile kind={s.kind} className="size-11 rounded-2xl" />
        <div className="min-w-0 flex-1">
          <h2 className="text-lg font-semibold tracking-tight wrap-anywhere">{s.title}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge color={KIND_COLOR[s.kind]}>{t(`snip.kind.${s.kind}`)}{s.language ? ` · ${s.language}` : ""}</Badge>
            {s.tags.map((tag) => <Badge key={tag}><Hash />{tag}</Badge>)}
          </div>
        </div>
        <div className="flex shrink-0 gap-1">
          <Button variant="ghost" size="icon" title={t(s.pinned ? "snip.unpin" : "snip.pin")} aria-label={t(s.pinned ? "snip.unpin" : "snip.pin")} aria-pressed={s.pinned} onPress={togglePin} className={cn(s.pinned && "text-accent-text")}><PushPin weight={s.pinned ? "fill" : "regular"} /></Button>
          <Button variant="ghost" size="icon" title={t("common.edit")} aria-label={t("common.edit")} onPress={onEdit}><PencilSimple /></Button>
          <Button variant="ghost" size="icon" title={t("common.delete")} aria-label={t("common.delete")} onPress={remove}><Trash /></Button>
        </div>
      </div>
      <Body s={s} values={values} />
      {fields.length > 0 && (
        <div className="rounded-2xl border border-hairline p-4" data-testid="snippet-fill">
          <p className="mb-3 flex items-center gap-1.5 text-xs font-semibold tracking-wide text-fg-subtle uppercase"><Sparkle className="size-3.5" />{t("snip.fill")}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {fields.map((p, i) => (
              <Field key={p.name} label={p.name}>
                <Textarea rows={1} data-fill={p.name} value={Object.hasOwn(values, p.name) ? values[p.name] : ""} placeholder={p.fallback ?? ""} autoFocus={focusFill && i === 0} onChange={(e) => onValues({ ...values, [p.name]: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (e.metaKey || e.ctrlKey || i === fields.length - 1)) { e.preventDefault(); void copy(); } }} className="min-h-10 resize-none py-2 [field-sizing:content]" />
              </Field>
            ))}
          </div>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="primary" onPress={copy} className="min-w-36" data-testid="snippet-copy">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={copied ? "y" : "n"} initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.6, opacity: 0 }} className="inline-flex items-center gap-2">{copied ? <Check weight="bold" /> : <Copy />}{t(copied ? "snip.copiedShort" : fields.length ? "snip.copyFilled" : "snip.copy")}</motion.span>
          </AnimatePresence>
        </Button>
        <span className="text-xs text-fg-muted" data-testid="snippet-uses">{t("snip.uses", { count: s.uses })}{s.lastUsedAt ? ` · ${formatRelativeTime(locale, s.lastUsedAt)}` : ""}</span>
      </div>
    </div>
  );
}

function Row({ s, query, active, onSelect, onQuickCopy }: { s: Snippet; query: string; active: boolean; onSelect: () => void; onQuickCopy: () => void }) {
  const t = useT();
  const preview = s.body.replace(/\s+/g, " ").slice(0, 140);
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ type: "spring", stiffness: 380, damping: 32 }} className="snippet-list-item relative">
      {active && <motion.span layoutId="snippet-active" className="absolute inset-0 rounded-2xl bg-accent/10 ring-1 ring-accent/40" transition={{ type: "spring", stiffness: 420, damping: 36 }} />}
      <div className="group relative flex items-center gap-3 rounded-2xl px-3 py-2.5 transition-colors hover:bg-fill">
        <button type="button" onClick={onSelect} aria-current={active || undefined} className="flex min-w-0 flex-1 items-center gap-3 text-left outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-xl">
          <KindTile kind={s.kind} />
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-medium text-fg">
              {s.pinned && <PushPin weight="fill" aria-label={t("snip.pinned")} className="size-3.5 shrink-0 text-accent-text" />}
              <span className="truncate"><Highlight text={s.title} query={query} /></span>
            </span>
            <span className={cn("mt-0.5 block truncate text-xs text-fg-muted", (s.kind === "command" || s.kind === "code") && "font-mono text-[11.5px]")}>{preview}</span>
          </span>
        </button>
        {s.uses > 0 && <span className="hidden text-[11px] tabular-nums text-fg-subtle sm:inline">{s.uses}×</span>}
        <Button variant="glass" size="icon" title={t("snip.copy")} aria-label={`${t("snip.copy")}: ${s.title}`} onPress={onQuickCopy} className="shrink-0 opacity-70 group-hover:opacity-100"><Copy /></Button>
      </div>
    </motion.li>
  );
}

export function SnippetsView() {
  const t = useT();
  const snippets = useStore((s) => s.snippets);
  const markUsed = useStore((s) => s.useSnippet);
  const wide = useMediaQuery("(min-width: 1024px)");
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<SnippetKind | "all">("all");
  const [tag, setTag] = useState<string>();
  const [selectedId, setSelectedId] = useState<string>();
  const [sheet, setSheet] = useState(false);
  const [editing, setEditing] = useState<{ snippet?: Snippet; key: number }>();
  const [filled, setFilled] = useState<Record<string, Record<string, string>>>({});
  const search = useRef<HTMLInputElement>(null);
  // Spotlight links to `/snippets?id=…`: show that snippet with every filter cleared, even when the page is already open.
  const wanted = useSearchParams().get("id") ?? undefined;
  const [seen, setSeen] = useState<string>();
  // Waits for the store to load the snippet before taking the id as handled.
  if (wanted !== seen && (!wanted || snippets.some((s) => s.id === wanted))) {
    setSeen(wanted);
    if (wanted) {
      setSelectedId(wanted);
      setQuery("");
      setKind("all");
      setTag(undefined);
      if (!wide) setSheet(true);
    }
  }

  const tags = useMemo(() => snippetTags(snippets), [snippets]);
  const activeTag = tag && tags.some((x) => x.tag === tag) ? tag : undefined;
  const shownTags = useMemo(() => {
    const first = tags.slice(0, 18);
    const active = tags.find((x) => x.tag === activeTag);
    return active && !first.includes(active) ? [...first, active] : first;
  }, [tags, activeTag]);
  const results = useMemo(() => searchSnippets(snippets, { query, ...(kind !== "all" ? { kind } : {}), ...(activeTag ? { tag: activeTag } : {}) }), [snippets, query, kind, activeTag]);
  const counts = useMemo(() => Object.fromEntries(SNIPPET_KINDS.map((k) => [k, snippets.filter((s) => s.kind === k).length])) as Record<SnippetKind, number>, [snippets]);
  const totalUses = snippets.reduce((n, s) => n + s.uses, 0);
  const top = useMemo(() => [...snippets].sort((a, b) => b.uses - a.uses)[0], [snippets]);
  const selected = results.find((s) => s.id === selectedId) ?? (wide ? results[0] : undefined);

  const openEditor = (snippet?: Snippet) => setEditing({ snippet, key: Date.now() });
  const select = (s: Snippet) => { setSelectedId(s.id); if (!wide) setSheet(true); };
  const quickCopy = async (s: Snippet) => {
    const values = filled[s.id] ?? {};
    if (missingValues(s.body, values).length) { select(s); toast(t("snip.fillFirst")); return; }
    if (!(await writeClipboard(copyText(s, values)))) { toast.error(t("snip.copyFailed")); return; }
    markUsed(s.id);
    toast.success(t("snip.copied"));
  };

  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing || isTypingTarget(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (e.key === "/") { e.preventDefault(); search.current?.focus(); }
      else if (e.key === "n") { e.preventDefault(); openEditor(); }
    };
    // Capture phase: runs before the app-wide shortcuts, which skip prevented events.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const onSearchKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    const i = results.findIndex((s) => s.id === selected?.id);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = results[Math.min(results.length - 1, Math.max(0, i + (e.key === "ArrowDown" ? 1 : -1)))];
      if (next) setSelectedId(next.id);
    } else if (e.key === "Enter" && (selected ?? results[0])) {
      e.preventDefault();
      void quickCopy(selected ?? results[0]);
    } else if (e.key === "Escape") setQuery("");
  };

  const detail = selected && <Detail key={selected.id} s={selected} values={filled[selected.id] ?? {}} onValues={(v) => setFilled((f) => ({ ...f, [selected.id]: v }))} focusFill={!wide} onEdit={() => openEditor(selected)} />;

  return (
    <Page title={t("nav.snippets")} subtitle={t("snip.subtitle")} hideActionsOnMobile hideCaptureOnMobile mobileActions={<Button variant="primary" size="icon" aria-label={t("snip.new")} title={t("snip.new")} onPress={() => openEditor()} className="size-11 rounded-xl"><Plus weight="bold" /></Button>} actions={<Button variant="primary" onPress={() => openEditor()} data-testid="snippet-new"><Plus />{t("snip.new")}</Button>}>
      <Stagger className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="snippet-stats">
        {([
          ["snip.stat.total", snippets.length, <Code key="i" />],
          ["snip.stat.copies", totalUses, <Copy key="i" />],
          ["snip.stat.pinned", snippets.filter((s) => s.pinned).length, <PushPin key="i" />],
          ["snip.stat.placeholders", snippets.filter((s) => placeholders(s.body).length).length, <Sparkle key="i" />],
        ] as const).map(([key, value, icon]) => (
          <Card key={key} interactive className="p-4">
            <div className="flex items-center gap-2 text-xs text-fg-muted"><span aria-hidden className="text-fg-subtle [&_svg]:size-4">{icon}</span>{t(key)}</div>
            <div className="mt-1 text-2xl font-semibold tracking-tight tabular-nums"><AnimatedNumber value={value} /></div>
            {key === "snip.stat.copies" && top?.uses ? <p className="mt-0.5 truncate text-[11px] text-fg-subtle">{t("snip.topUsed", { title: top.title })}</p> : null}
          </Card>
        ))}
      </Stagger>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <Card className="snippets-library p-3 sm:p-4">
          <div className="relative">
            <MagnifyingGlass aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-subtle" />
            <Input ref={search} value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={onSearchKey} placeholder={t("snip.search")} aria-label={t("snip.search")} className="snippet-search h-11 pr-16 pl-9 text-[15px]" data-testid="snippet-search" />
            <span className="absolute top-1/2 right-3 hidden -translate-y-1/2 sm:block">{query ? <button type="button" onClick={() => setQuery("")} aria-label={t("common.close")} className="grid size-6 place-items-center rounded-full text-fg-muted hover:bg-fill"><X className="size-3.5" /></button> : <Kbd>/</Kbd>}</span>
          </div>
          <div className="mt-3 overflow-x-auto pb-1">
            <Segmented label={t("snip.kind")} value={kind} onChange={setKind} options={[{ value: "all" as const, label: `${t("common.all")} ${snippets.length}` }, ...SNIPPET_KINDS.map((k) => ({ value: k, label: `${t(`snip.kind.${k}`)} ${counts[k]}`, icon: KIND_ICON[k] }))]} />
          </div>
          {tags.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1.5" data-testid="snippet-tags">
              {shownTags.map(({ tag: name, count }) => (
                <motion.button key={name} type="button" whileTap={{ scale: 0.94 }} onClick={() => setTag(activeTag === name ? undefined : name)} aria-pressed={activeTag === name} className={cn("inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-medium transition-colors", activeTag === name ? "bg-accent text-white" : "bg-fill text-fg-muted hover:bg-fill-strong hover:text-fg")}>
                  <Hash className="size-3" />{name}<span className="opacity-60 tabular-nums">{count}</span>
                </motion.button>
              ))}
            </div>
          )}
          <div className="mt-3 border-t border-hairline pt-2">
            {results.length ? (
              <LayoutGroup>
                <ul className="space-y-0.5" data-testid="snippet-list">
                  <AnimatePresence initial={false}>
                    {results.map((s) => <Row key={s.id} s={s} query={query} active={s.id === selected?.id} onSelect={() => select(s)} onQuickCopy={() => void quickCopy(s)} />)}
                  </AnimatePresence>
                </ul>
              </LayoutGroup>
            ) : (
              <EmptyState icon={snippets.length ? <MagnifyingGlass /> : <Code />} title={t(snippets.length ? "snip.noMatch" : "snip.empty")} hint={t(snippets.length ? "snip.noMatchHint" : "snip.emptyHint")} action={<Button variant="primary" onPress={() => openEditor()}><Plus />{t("snip.new")}</Button>} />
            )}
          </div>
          <p className="mt-3 hidden items-center gap-1.5 px-1 text-[11px] text-fg-subtle sm:flex"><Kbd>↑</Kbd><Kbd>↓</Kbd>{t("snip.keysMove")}<Kbd>↵</Kbd>{t("snip.keysCopy")}<Kbd>N</Kbd>{t("snip.keysNew")}</p>
        </Card>

        {wide && (
          <Card strong className="sticky top-4 self-start">
            <CardHeader title={t("snip.preview")} icon={<Sparkle />} />
            <AnimatePresence mode="wait">
              {detail ? <motion.div key={selected.id} initial={{ opacity: 0, x: 12 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -12 }} transition={{ duration: 0.18 }}>{detail}</motion.div> : <EmptyState icon={<Code />} title={t("snip.pick")} />}
            </AnimatePresence>
          </Card>
        )}
      </div>

      {!wide && selected && <Dialog open={sheet} onOpenChange={setSheet} title={selected.title} hideTitle>{detail}</Dialog>}
      {editing && <Editor key={editing.key} open onOpenChange={(o) => { if (!o) setEditing(undefined); }} initial={editing.snippet} />}
    </Page>
  );
}
