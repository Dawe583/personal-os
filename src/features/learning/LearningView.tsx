"use client";

import { ArrowSquareOut, BookmarkSimple, Brain, Check, FileText, Flame, Minus, Play, Plus, Stack, Star, Trash, Trophy } from "@/components/icons";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useEffectEvent, useMemo, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Button, Card, CardHeader, EmptyState, Field, Input, ProgressBar, ProgressRing, Segmented, Stagger, Textarea } from "@/components/ui/primitives";
import { formatDue, formatShortDay } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { nextIntervals } from "@/lib/learning";
import { useStore } from "@/lib/store";
import { BOOK_STATUSES, GRADES, type Book, type BookStatus, type DayKey, type Flashcard, type Grade } from "@/lib/types";
import { cn } from "@/lib/utils";
import { coverHue, decks, dueCards, finishedIn, goalPace, reviewHeat, reviewStreak } from "./stats";

const GRADE_STYLE: Record<Grade, string> = {
  again: "border-danger/30 text-danger hover:bg-danger/10",
  hard: "border-warning/30 text-warning hover:bg-warning/10",
  good: "border-success/30 text-success hover:bg-success/10",
  easy: "border-accent/30 text-accent-text hover:bg-accent/10",
};
const tile = "flex cursor-pointer flex-col justify-between gap-5 text-left transition-colors hover:border-accent/40";
const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
const isTyping = (el: EventTarget | null) => el instanceof HTMLElement && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName));

function Overview({ today }: { today: DayKey }) {
  const t = useT();
  const { books, articles, cards, yearlyBooks, reviews } = useStore((s) => s.learning);
  const setYearlyBooks = useStore((s) => s.setYearlyBooks);
  const year = Number(today.slice(0, 4));
  const done = finishedIn(books, year).length;
  const pace = Math.round((done - goalPace(yearlyBooks, today)) * 10) / 10;
  const due = dueCards(cards, today).length;
  const reviewed = reviews[today] ?? 0;
  const streak = reviewStreak(reviews, today);
  const unread = articles.filter((a) => !a.readOn).length;
  const readMonth = articles.filter((a) => a.readOn?.startsWith(today.slice(0, 7))).length;

  return (
    <Stagger className="learning-overview compact-overview grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4" data-testid="learning-overview">
      <Card className="learning-goal col-span-2 flex flex-col justify-between gap-5 md:col-span-1">
        <div className="flex items-center gap-3">
          <ProgressRing value={done / yearlyBooks} size={48} stroke={4} color="var(--warning)" label={t("learning.goal", { year: String(year) })}>
            <Trophy className="size-5 text-warning" />
          </ProgressRing>
          <p className="min-w-0 flex-1 text-xs font-medium text-fg-muted">{t("learning.goal", { year: String(year) })}</p>
          <div className="learning-goal-stepper metric-stepper" data-testid="learning-goal-stepper">
            <Button size="icon-sm" variant="ghost" aria-label={t("learning.goalLess")} disabled={yearlyBooks <= 1} onClick={() => setYearlyBooks(yearlyBooks - 1)}><Minus /></Button>
            <Button size="icon-sm" variant="ghost" aria-label={t("learning.goalMore")} onClick={() => setYearlyBooks(yearlyBooks + 1)}><Plus /></Button>
          </div>
        </div>
        <div className="min-w-0">
          <p className="tabular text-[28px] leading-tight font-semibold tracking-tight wrap-anywhere">{t("learning.goalOf", { done: String(done), goal: String(yearlyBooks) })}</p>
          <p className={cn("truncate text-xs", pace > 0 ? "text-success" : pace < 0 ? "text-warning" : "text-fg-subtle")}>
            {pace >= 0.5 ? t("learning.ahead", { count: String(Math.floor(pace)) }) : pace <= -0.5 ? t("learning.behind", { count: String(Math.ceil(-pace)) }) : t("learning.onPace")}
          </p>
        </div>
      </Card>
      <Card className={tile} role="button" tabIndex={0} onClick={() => scrollTo("learning-review")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && scrollTo("learning-review")}>
        <div className="learning-metric-header flex items-center gap-3">
          <ProgressRing value={reviewed + due ? reviewed / (reviewed + due) : cards.length ? 1 : 0} size={48} stroke={4} color="var(--accent)" label={t("learning.due")}>
            <Brain className="size-5 text-accent-text" />
          </ProgressRing>
          <p className="text-xs font-medium text-fg-muted">{t("learning.due")}</p>
        </div>
        <div className="min-w-0">
          <p className="tabular text-[32px] font-semibold tracking-tight"><AnimatedNumber value={due} /></p>
          <p className="truncate text-xs text-fg-subtle">{t("learning.reviewedToday", { count: String(reviewed) })}</p>
          {streak > 0 && <p className="flex items-center gap-1 truncate text-xs text-accent-text"><Flame className="size-3.5" />{t("learning.streak", { count: String(streak) })}</p>}
        </div>
      </Card>
      <Card className={tile} role="button" tabIndex={0} onClick={() => scrollTo("learning-articles")} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && scrollTo("learning-articles")}>
        <div className="learning-metric-header flex items-center gap-3">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-success/10 text-success"><FileText className="size-6" /></span>
          <p className="text-xs font-medium text-fg-muted">{t("learning.readingList")}</p>
        </div>
        <div className="min-w-0">
          <p className="tabular text-[32px] font-semibold tracking-tight">{unread}</p>
          <p className="text-xs text-fg-muted">{t("learning.unreadCount", { count: String(unread) })}</p>
          <p className="truncate text-xs text-fg-subtle">{t("learning.readMonth", { count: String(readMonth) })}</p>
        </div>
      </Card>
    </Stagger>
  );
}

function Review({ today }: { today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const cards = useStore((s) => s.learning.cards);
  const reviewCard = useStore((s) => s.reviewCard);
  const [deck, setDeck] = useState("");
  const [flipped, setFlipped] = useState(false);
  const [later, setLater] = useState<string[]>([]);
  const deckNames = useMemo(() => [...new Set(cards.map((c) => c.deck))].sort(), [cards]);
  const activeDeck = deckNames.includes(deck) ? deck : "";
  const queue = useMemo(() => {
    const due = dueCards(cards, today, activeDeck || undefined);
    const rank = (c: Flashcard) => later.indexOf(c.id);
    return [...due.filter((c) => rank(c) < 0), ...due.filter((c) => rank(c) >= 0).sort((a, b) => rank(a) - rank(b))];
  }, [cards, today, activeDeck, later]);
  const card = queue[0];
  const intervals = card ? nextIntervals(card) : null;
  const nextDue = cards.filter((c) => c.due > today && (!activeDeck || c.deck === activeDeck)).map((c) => c.due).sort()[0];

  const grade = (g: Grade) => {
    if (!card) return;
    reviewCard(card.id, g);
    setLater((l) => (g === "again" ? [...l.filter((id) => id !== card.id), card.id] : l.filter((id) => id !== card.id)));
    setFlipped(false);
  };

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (!card || e.defaultPrevented || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
    // A focused button handles Space itself (the card flips, a grade or deck is chosen).
    if (e.key === " " && e.target === document.body) {
      e.preventDefault();
      setFlipped((f) => !f);
    } else if (flipped && /^[1-4]$/.test(e.key)) {
      e.preventDefault();
      grade(GRADES[Number(e.key) - 1]);
    }
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKey(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const label = (g: Grade) => (g === "again" || !intervals ? t("learning.now") : t("learning.days", { count: String(intervals[g]) }));

  return (
    <Card id="learning-review" data-testid="learning-review" className="scroll-mt-20">
      <CardHeader
        title={t("learning.review")}
        icon={<Brain />}
        action={deckNames.length > 1 && (
          <Segmented label={t("learning.deck")} value={activeDeck || "*"} onChange={(v) => { setDeck(v === "*" ? "" : v); setFlipped(false); }} options={[{ value: "*", label: t("learning.allDecks") }, ...deckNames.map((d) => ({ value: d, label: d }))]} />
        )}
      />
      {!cards.length ? (
        <EmptyState icon={<Stack />} title={t("learning.noCards")} hint={t("learning.noCardsHint")} />
      ) : !card ? (
        <EmptyState icon={<Check />} title={t("learning.allDone")} hint={nextDue ? t("learning.nextDue", { when: formatDue(locale, nextDue, today) }) : undefined} />
      ) : (
        <div className="space-y-6">
          <div className="flex items-center justify-between text-xs text-fg-subtle">
            <span className="rounded-full border border-hairline px-2 py-0.5">{card.deck}</span>
            <span className="tabular">{t("learning.left", { count: String(queue.length) })}</span>
          </div>
          <div style={{ perspective: 1200 }}>
            <motion.button
              type="button"
              data-flashcard="1"
              aria-label={flipped ? card.back : card.front}
              onClick={() => setFlipped((f) => !f)}
              animate={{ rotateY: flipped ? 180 : 0 }}
              transition={{ type: "spring", stiffness: 260, damping: 26 }}
              className="relative grid h-52 w-full cursor-pointer [transform-style:preserve-3d] focus-visible:outline-none"
            >
              <span className="learning-flashcard-face glass-strong absolute inset-0 grid place-items-center rounded-2xl p-6 text-center text-xl font-semibold tracking-tight [backface-visibility:hidden]">{card.front}</span>
              <span className="learning-flashcard-face glass-strong absolute inset-0 grid place-items-center rounded-2xl bg-[linear-gradient(135deg,color-mix(in_oklab,var(--accent)_14%,transparent),transparent)] p-6 text-center text-lg [backface-visibility:hidden] [transform:rotateY(180deg)]" data-testid="flashcard-back">
                {card.back}
              </span>
            </motion.button>
          </div>
          <AnimatePresence mode="wait" initial={false}>
            {flipped ? (
              <motion.div key="grades" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {GRADES.map((g, i) => (
                  <button key={g} type="button" onClick={() => grade(g)} className={cn("flex flex-col items-center rounded-xl border px-2 py-2 text-sm font-medium transition-colors", GRADE_STYLE[g])}>
                    <span>{t(`learning.grade.${g}`)}</span>
                    <span className="tabular text-[11px] opacity-70">{i + 1} · {label(g)}</span>
                  </button>
                ))}
              </motion.div>
            ) : (
              <motion.div key="show" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Button variant="primary" className="w-full" onClick={() => setFlipped(true)}><Play />{t("learning.showAnswer")}</Button>
              </motion.div>
            )}
          </AnimatePresence>
          <p className="hidden text-center text-[11px] text-fg-subtle sm:block">{t("learning.keys")}</p>
        </div>
      )}
    </Card>
  );
}

function Heatmap({ today }: { today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const reviews = useStore((s) => s.learning.reviews);
  const weeks = reviewHeat(reviews, today, 18);
  const max = Math.max(1, ...Object.values(reviews));
  const shade = (n: number) => (n === 0 ? 0 : 0.25 + 0.75 * Math.min(1, n / max));
  return (
    <Card>
      <CardHeader title={t("learning.heat")} icon={<Flame />} />
      <div className="flex gap-1 overflow-x-auto pb-1">
        {weeks.map((week, w) => (
          <div key={w} className="flex flex-col gap-1">
            {week.map(({ day, count, future }, d) => (
              <motion.div
                key={day}
                initial={{ opacity: 0, scale: 0.6 }}
                animate={{ opacity: future ? 0.15 : 1, scale: 1 }}
                transition={{ delay: (w * 7 + d) * 0.003 }}
                title={t("learning.heatDay", { day: formatShortDay(locale, day), count: String(count) })}
                className={cn("size-3.5 rounded-[4px] border border-hairline", day === today && "ring-1 ring-accent")}
                style={{ background: count ? `color-mix(in oklab, var(--accent) ${Math.round(shade(count) * 100)}%, transparent)` : "var(--fill)" }}
              />
            ))}
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-end gap-1 text-[11px] text-fg-subtle">
        {t("learning.less")}
        {[0, 0.25, 0.5, 0.75, 1].map((s) => <span key={s} className="size-3 rounded-[3px] border border-hairline" style={{ background: s ? `color-mix(in oklab, var(--accent) ${s * 100}%, transparent)` : "var(--fill)" }} />)}
        {t("learning.more")}
      </div>
    </Card>
  );
}

function Cover({ book }: { book: Book }) {
  const hue = coverHue(book.title);
  const initials = book.title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("");
  return (
    <div aria-hidden className="relative grid h-16 w-12 shrink-0 place-items-center overflow-hidden rounded-md text-sm font-bold text-white shadow-md" style={{ background: `linear-gradient(145deg, hsl(${hue} 70% 55%), hsl(${(hue + 40) % 360} 65% 35%))` }}>
      <span className="absolute inset-y-0 left-0 w-1.5 bg-black/20" />
      {initials}
    </div>
  );
}

function PageProgress({ book }: { book: Book }) {
  const t = useT();
  const updateBook = useStore((s) => s.updateBook);
  const [draft, setDraft] = useState(String(book.page));
  const [saved, setSaved] = useState(book.page);
  if (saved !== book.page) {
    setSaved(book.page);
    setDraft(String(book.page));
  }
  const commit = (text: string) => {
    const n = Number(text);
    if (text.trim() && Number.isFinite(n)) updateBook(book.id, { page: Math.round(n) });
  };
  const step = () => {
    const next = Math.min(book.pages ?? Infinity, book.page + 10);
    setDraft(String(next));
    commit(String(next));
  };
  return (
    <div className="mt-2 space-y-1.5">
      {book.pages ? <ProgressBar label={book.title} value={book.page / book.pages} color={`hsl(${coverHue(book.title)} 70% 55%)`} /> : null}
      <div className="flex items-center gap-2 text-xs text-fg-muted">
        <Input type="number" min={0} max={book.pages} className="h-8 w-20 px-2 text-xs" aria-label={t("learning.pageLabel", { title: book.title })} value={draft} onChange={(e) => setDraft(e.target.value)} onBlur={(e) => commit(e.target.value)} onKeyDown={(e) => e.key === "Enter" && commit(e.currentTarget.value)} />
        <span className="tabular">{book.pages ? t("learning.pageOf", { page: String(book.page), pages: String(book.pages) }) : null}</span>
        <Button size="sm" variant="ghost" className="ml-auto" onClick={step}>+10</Button>
      </div>
    </div>
  );
}

function BookRow({ book }: { book: Book }) {
  const t = useT();
  const locale = useLocale();
  const { updateBook, deleteBook } = useStore.getState();
  const remove = () => {
    deleteBook(book.id);
    toast(t("learning.bookRemoved"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreBook(book) } });
  };
  return (
    <motion.li layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16 }} className="group flex gap-3 rounded-xl p-2 transition-colors hover:bg-fill">
      <Cover book={book} />
      <div className="min-w-0 flex-1">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{book.title}</p>
            {book.author && <p className="truncate text-xs text-fg-muted">{book.author}</p>}
          </div>
          <Button size="icon-sm" variant="ghost" className="opacity-60 group-hover:opacity-100" aria-label={t("common.delete")} onClick={remove}><Trash /></Button>
        </div>
        {book.status === "reading" && (
          <>
            <PageProgress key={book.id} book={book} />
            <Button size="sm" variant="ghost" className="mt-1 -ml-2 text-success" onClick={() => updateBook(book.id, { status: "done" })}><Check />{t("learning.finish")}</Button>
          </>
        )}
        {book.status === "want" && <Button size="sm" variant="ghost" className="mt-1 -ml-2" onClick={() => updateBook(book.id, { status: "reading" })}><Play />{t("learning.start")}</Button>}
        {book.status === "done" && (
          <div className="mt-1 flex items-center gap-2">
            <div className="flex">
              {[1, 2, 3, 4, 5].map((n) => (
                <motion.button key={n} type="button" whileTap={{ scale: 0.8 }} aria-label={t("learning.rate", { count: String(n) })} aria-pressed={(book.rating ?? 0) >= n} onClick={() => updateBook(book.id, { rating: book.rating === n ? undefined : n })} className="p-0.5">
                  <Star className={cn("size-4 transition-colors", (book.rating ?? 0) >= n ? "fill-warning text-warning" : "text-fg-subtle")} weight={(book.rating ?? 0) >= n ? "fill" : "regular"} />
                </motion.button>
              ))}
            </div>
            {book.finishedOn && <span className="text-xs text-fg-subtle">{t("learning.finishedOn", { date: formatShortDay(locale, book.finishedOn) })}</span>}
          </div>
        )}
      </div>
    </motion.li>
  );
}

function Books() {
  const t = useT();
  const books = useStore((s) => s.learning.books);
  const addBook = useStore((s) => s.addBook);
  const [tab, setTab] = useState<BookStatus>("reading");
  const [adding, setAdding] = useState(false);
  const shown = books.filter((b) => b.status === tab).sort((a, b) => (tab === "done" ? (b.finishedOn ?? "").localeCompare(a.finishedOn ?? "") : b.updatedAt.localeCompare(a.updatedAt)));
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    const title = String(form.get("title") ?? "").trim();
    if (!title) return;
    const pages = Number(form.get("pages"));
    addBook({ title, author: String(form.get("author") ?? ""), pages: Number.isFinite(pages) && pages > 0 ? pages : undefined, status: tab });
    e.currentTarget.reset();
    setAdding(false);
  };
  return (
    <Card data-testid="learning-books">
      <CardHeader title={t("learning.books")} icon={<BookmarkSimple />} action={<Button size="sm" variant={adding ? "ghost" : "glass"} onClick={() => setAdding((a) => !a)}>{adding ? t("common.cancel") : <><Plus />{t("learning.addBook")}</>}</Button>} />
      <Segmented label={t("learning.books")} value={tab} onChange={setTab} options={BOOK_STATUSES.map((s) => ({ value: s, label: `${t(`learning.status.${s}`)} ${books.filter((b) => b.status === s).length}` }))} className="mb-3 w-full [&>*]:flex-1" />
      <AnimatePresence initial={false}>
        {adding && (
          <motion.form key="add" initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} onSubmit={submit} className="overflow-hidden">
            <div className="grid gap-2 pb-3 sm:grid-cols-[1.4fr_1fr_80px_auto] sm:items-end">
              <Field label={t("learning.title")}><Input name="title" required maxLength={300} autoFocus /></Field>
              <Field label={t("learning.author")}><Input name="author" maxLength={300} /></Field>
              <Field label={t("learning.pages")}><Input name="pages" type="number" min={1} max={100000} /></Field>
              <Button type="submit" variant="primary">{t("common.add")}</Button>
            </div>
          </motion.form>
        )}
      </AnimatePresence>
      {shown.length ? (
        <ul className="-mx-2 space-y-1"><AnimatePresence initial={false}>{shown.map((b) => <BookRow key={b.id} book={b} />)}</AnimatePresence></ul>
      ) : (
        <EmptyState icon={<BookmarkSimple />} title={t("learning.noBooks")} />
      )}
    </Card>
  );
}

function Articles() {
  const t = useT();
  const locale = useLocale();
  const articles = useStore((s) => s.learning.articles);
  const { addArticle, toggleArticleRead, deleteArticle } = useStore.getState();
  const [tab, setTab] = useState<"unread" | "read" | "all">("unread");
  const [url, setUrl] = useState("");
  const [title, setTitle] = useState("");
  const shown = articles.filter((a) => (tab === "all" ? true : tab === "read" ? a.readOn : !a.readOn)).sort((a, b) => (b.readOn ?? b.createdAt).localeCompare(a.readOn ?? a.createdAt));
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const raw = url.trim();
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    try {
      const parsed = new URL(href);
      if (!parsed.hostname.includes(".")) throw new Error();
    } catch {
      toast.error(t("learning.badUrl"));
      return;
    }
    addArticle({ url: href, title });
    setUrl("");
    setTitle("");
    setTab("unread");
  };
  const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  return (
    <Card id="learning-articles" data-testid="learning-articles" className="scroll-mt-20">
      <CardHeader title={t("learning.articles")} icon={<FileText />} action={<Segmented label={t("learning.articles")} value={tab} onChange={setTab} options={[{ value: "unread", label: t("learning.unread") }, { value: "read", label: t("learning.read") }, { value: "all", label: t("common.all") }]} />} />
      <form onSubmit={submit} className="mb-3 grid gap-2 sm:grid-cols-[1.2fr_1fr_auto]">
        <Input aria-label={t("learning.url")} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={2000} />
        <Input aria-label={t("learning.titleOptional")} placeholder={t("learning.titleOptional")} value={title} onChange={(e) => setTitle(e.target.value)} maxLength={500} />
        <Button type="submit" variant="primary" disabled={!url.trim()}><Plus />{t("learning.saveArticle")}</Button>
      </form>
      {shown.length ? (
        <ul className="-mx-2 space-y-0.5">
          <AnimatePresence initial={false}>
            {shown.map((a) => (
              <motion.li key={a.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, x: 16 }} className="group flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-fill">
                <button type="button" role="checkbox" aria-checked={!!a.readOn} aria-label={a.readOn ? t("learning.markUnread") : t("learning.markRead")} onClick={() => toggleArticleRead(a.id)} className={cn("grid size-5 shrink-0 place-items-center rounded-md border transition-colors", a.readOn ? "border-success bg-success text-white" : "border-hairline-strong hover:border-success")}>
                  <AnimatePresence>{a.readOn && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} exit={{ scale: 0 }}><Check className="size-3.5" weight="bold" /></motion.span>}</AnimatePresence>
                </button>
                <div className="min-w-0 flex-1">
                  <a href={a.url} target="_blank" rel="noopener noreferrer" className={cn("block truncate text-sm font-medium hover:text-accent-text", a.readOn && "text-fg-muted line-through decoration-fg-subtle")}>{a.title}</a>
                  <p className="truncate text-xs text-fg-subtle">{host(a.url)}{a.readOn ? ` · ${formatShortDay(locale, a.readOn)}` : ""}</p>
                </div>
                <a href={a.url} target="_blank" rel="noopener noreferrer" aria-label={t("common.open")} className="grid size-8 place-items-center rounded-lg text-fg-muted opacity-60 hover:bg-fill-strong hover:text-fg group-hover:opacity-100"><ArrowSquareOut className="size-4" /></a>
                <Button size="icon-sm" variant="ghost" className="opacity-60 group-hover:opacity-100" aria-label={t("common.delete")} onClick={() => { deleteArticle(a.id); toast(t("learning.articleRemoved"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreArticle(a) } }); }}><Trash /></Button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <EmptyState icon={<FileText />} title={t("learning.noArticles")} />
      )}
    </Card>
  );
}

const RECENT_CARDS = 6;

function Cards({ today }: { today: DayKey }) {
  const t = useT();
  const cards = useStore((s) => s.learning.cards);
  const { addCard, deleteCard } = useStore.getState();
  const stats = decks(cards, today);
  const [deck, setDeck] = useState(stats[0]?.deck ?? "");
  const [front, setFront] = useState("");
  const [back, setBack] = useState("");
  const [showAll, setShowAll] = useState(false);
  const deckCards = cards.filter((c) => c.deck === deck.trim()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const recent = showAll ? deckCards : deckCards.slice(0, RECENT_CARDS);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!deck.trim() || !front.trim() || !back.trim()) return;
    addCard({ deck, front, back });
    toast.success(t("learning.cardAdded", { deck: deck.trim() }));
    setFront("");
    setBack("");
  };
  return (
    <Card data-testid="learning-cards">
      <CardHeader title={t("learning.cards")} icon={<Stack />} />
      {stats.length > 0 && (
        <div className="mb-4 grid gap-2 sm:grid-cols-2">
          {stats.map((d) => (
            <button key={d.deck} type="button" onClick={() => setDeck(d.deck)} className={cn("rounded-xl border p-3 text-left transition-colors", deck.trim() === d.deck ? "border-accent/50 bg-accent/5" : "border-hairline hover:bg-fill")}>
              <p className="truncate text-sm font-semibold">{d.deck}</p>
              <p className="mb-2 truncate text-[11px] text-fg-subtle">{t("learning.deckStats", { due: String(d.due), total: String(d.total), mastered: String(d.mastered) })}</p>
              <ProgressBar label={d.deck} value={d.mastered / d.total} color="var(--success)" />
            </button>
          ))}
        </div>
      )}
      <form onSubmit={submit} className="space-y-2">
        <Field label={t("learning.deck")}>
          <Input value={deck} onChange={(e) => setDeck(e.target.value)} list="learning-decks" maxLength={100} />
          <datalist id="learning-decks">{stats.map((d) => <option key={d.deck} value={d.deck} />)}</datalist>
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("learning.front")}><Textarea rows={2} value={front} onChange={(e) => setFront(e.target.value)} maxLength={2000} /></Field>
          <Field label={t("learning.back")}><Textarea rows={2} value={back} onChange={(e) => setBack(e.target.value)} maxLength={2000} /></Field>
        </div>
        <Button type="submit" variant="primary" className="w-full" disabled={!deck.trim() || !front.trim() || !back.trim()}><Plus />{t("learning.addCard")}</Button>
      </form>
      {recent.length > 0 && (
        <ul className="-mx-2 mt-3 space-y-0.5">
          <AnimatePresence initial={false}>
            {recent.map((c) => (
              <motion.li key={c.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, x: 16 }} className="group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-fill">
                <span className="min-w-0 flex-1 truncate">{c.front}</span>
                <span className="min-w-0 flex-1 truncate text-fg-muted">{c.back}</span>
                <Button size="icon-sm" variant="ghost" className="opacity-60 group-hover:opacity-100" aria-label={t("common.delete")} onClick={() => { deleteCard(c.id); toast(t("learning.cardRemoved"), { action: { label: t("common.undo"), onClick: () => useStore.getState().restoreCard(c) } }); }}><Trash /></Button>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {deckCards.length > RECENT_CARDS && (
        <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={() => setShowAll((v) => !v)}>
          {showAll ? t("learning.showFewer") : t("learning.showAllCards", { count: String(deckCards.length) })}
        </Button>
      )}
    </Card>
  );
}

export function LearningView() {
  const t = useT();
  const today = useToday();
  return (
    <Page title={t("nav.learning")} subtitle={t("learning.subtitle")}>
      <Overview today={today} />
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        <div className="min-w-0 space-y-5">
          <Review today={today} />
          <Heatmap today={today} />
        </div>
        <Books />
      </div>
      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Articles />
        <Cards today={today} />
      </div>
    </Page>
  );
}
