"use client";
import { readFinanceBackup, usePortfolio } from "@/features/finance/portfolioState";
import { useQuotes } from "@/features/finance/useMarket";
import { readFocusHistory } from "@/features/focus/state";

import { ArrowUp, CalendarCheck, Check, CheckSquareOffset, Cpu, FileText, ReceiptText, Sparkle, Trash, Tray, TreeStructure, Trophy, X } from "@/components/icons";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, Field, Input, Textarea } from "@/components/ui/primitives";
import { detectIntent, localReply } from "@/lib/assistant";
import { buildScope, cloudModules, isExpenseCategory, loadScope, readable, scopedReply, useScope } from "@/lib/assistant-scope";
import { noteContextReply } from "@/lib/note-context";
import { askModel, CLOUD_MESSAGE_LIMIT, isAssistantConfigured } from "@/lib/assistant-client";
import { dayKey } from "@/lib/dates";
import { formatDue, formatNumber } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import type { ChatAction, ChatMessage, Note } from "@/lib/types";
import { cn, uid } from "@/lib/utils";
import { CloudWeeklyReview } from "./CloudWeeklyReview";
import { NotesContextPicker } from "./NotesContextPicker";
import { ScopePicker } from "./ScopePicker";

const PROMPTS: { label: MessageKey; prompt: MessageKey; icon: typeof Sparkle }[] = [
  { label: "assistant.prompt.finance", prompt: "assistant.prompt.finance.text", icon: Sparkle },
  { label: "assistant.prompt.summary", prompt: "assistant.prompt.summary.text", icon: CalendarCheck },
  { label: "assistant.prompt.triage", prompt: "assistant.prompt.triage.text", icon: Tray },
  { label: "assistant.prompt.breakdown", prompt: "assistant.prompt.breakdown.text", icon: TreeStructure },
  { label: "assistant.prompt.week", prompt: "assistant.prompt.week.text", icon: Trophy },
];

function ActionCard({ action, onApply, onDismiss }: { action: ChatAction; onApply: () => void; onDismiss: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const status = action.status ?? "proposed";
  const project = useStore((s) => s.projects.find((p) => p.id === action.projectId));
  const expense = action.type === "add_expense";
  const Icon = action.type === "add_note" ? FileText : expense ? ReceiptText : CheckSquareOffset;
  return (
    <div className={cn("glass-soft flex flex-wrap items-center gap-3 rounded-2xl py-2 pr-2 pl-3.5", status === "dismissed" && "opacity-50")}>
      <Icon className="size-4 shrink-0 text-fg-muted" />
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14px] font-medium [overflow-wrap:anywhere]", status === "dismissed" && "line-through")}>
          {expense ? <><span className="tabular-nums">{formatNumber(locale, (action.amountMinor ?? 0) / 100, { style: "currency", currency: action.currency ?? "EUR" })}</span>{action.title && <span className="text-fg-muted"> · {action.title}</span>}</> : action.title}
        </p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          {t(action.type === "add_note" ? "assistant.action.note" : expense ? "assistant.action.expense" : "assistant.action.task")}
          {expense && action.category && isExpenseCategory(action.category) && <span>· {t(`exp.category.${action.category}`)}</span>}
          {action.due && <span>· {formatDue(locale, action.due, today)}</span>}
          {action.priority ? <span>· {t(`priority.${action.priority}`)}</span> : null}
        </p>
        {project && <p className="text-xs text-fg-muted [overflow-wrap:anywhere]">{t("tasks.project")}: {project.name}</p>}
      </div>
      {status === "proposed" ? (
        <>
          <Button size="icon-sm" variant="ghost" onClick={onDismiss} aria-label={t("assistant.dismiss")}>
            <X />
          </Button>
          <Button size="sm" variant="primary" onClick={onApply}>
            <Check />
            {t("assistant.apply")}
          </Button>
        </>
      ) : (
        <Badge className={status === "applied" ? "bg-success/15 text-success" : undefined}>{status === "applied" ? t("assistant.applied") : t("assistant.dismissed")}</Badge>
      )}
      {action.body?.trim() && (
        <div className="w-full min-w-0 border-t border-hairline pt-2 pb-1 pr-1">
          <p className="mb-1 text-xs font-medium text-fg-muted">{t(action.type === "add_note" ? "assistant.preview.note" : "assistant.preview.steps")}</p>
          <div className="prose-note text-sm break-words">
            <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{action.body}</Markdown>
          </div>
        </div>
      )}
    </div>
  );
}

function changedActions(message: ChatMessage, index: number | null, status: "applied" | "dismissed") {
  const { addTask, addNote, saveExpense } = useStore.getState();
  return message.actions?.map((action, i) => {
    if (action.status !== "proposed" || (index !== null && i !== index)) return action;
    if (status === "applied") {
      if (action.type === "add_task" && action.title) addTask({ title: action.title, note: action.body, due: action.due, priority: action.priority, projectId: action.projectId });
      if (action.type === "add_note" && action.title) addNote({ title: action.title, body: action.body ?? "" });
      if (action.type === "add_expense" && action.amountMinor && action.currency) {
        const saved = saveExpense({
          date: action.due ?? dayKey(), vendor: action.title, totalMinor: action.amountMinor, currency: action.currency,
          category: isExpenseCategory(action.category) ? action.category : "other", paidBy: "card", deductible: false,
        });
        if (!saved) return action;
      }
    }
    return { ...action, status };
  });
}

function Transcript({ chat, onAction, busy = false }: {
  chat: ChatMessage[];
  onAction: (id: string, index: number | null, status: "applied" | "dismissed") => void;
  busy?: boolean;
}) {
  const t = useT();
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (chat.length) endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.length, busy]);

  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      {chat.map((m) =>
        m.role === "user" ? (
          <div key={m.id} className="ml-auto min-w-0 max-w-[85%] rounded-[20px] rounded-br-md bg-accent bg-[linear-gradient(180deg,rgb(255_255_255/0.14),transparent)] px-4 py-2.5 text-[14.5px] shadow-accent whitespace-pre-wrap text-accent-fg [overflow-wrap:anywhere]">
            {m.content}
          </div>
        ) : (
          <Card key={m.id} className="mr-auto flex min-w-0 max-w-full flex-col gap-3 rounded-bl-md px-4 py-3.5 [overflow-wrap:anywhere] sm:max-w-[92%]">
            <div className="prose-note">
              <Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{m.content}</Markdown>
            </div>
            {m.actions?.map((a, i) => <ActionCard key={i} action={a} onApply={() => onAction(m.id, i, "applied")} onDismiss={() => onAction(m.id, i, "dismissed")} />)}
            {m.actions && m.actions.filter((a) => a.status === "proposed").length > 1 && (
              <Button size="sm" className="self-start" onClick={() => onAction(m.id, null, "applied")}>
                <Check />
                {t("assistant.applyAll")}
              </Button>
            )}
            <p className="flex items-center gap-1.5 text-[11px] text-fg-subtle">
              <Cpu className="size-3" />
              {m.source === "model" ? t("assistant.source.model") : t("assistant.source.local")}
            </p>
          </Card>
        ),
      )}
      {busy && <p className="text-sm text-fg-muted">{t("assistant.thinking")}…</p>}
      <div ref={endRef} className="scroll-mb-[calc(var(--dock-h)+env(safe-area-inset-bottom)+9.5rem)] lg:scroll-mb-36" />
    </div>
  );
}

function Composer({ input, setInput, send, disabled, maxLength }: {
  input: string;
  setInput: (value: string) => void;
  send: (value: string) => void;
  disabled?: boolean;
  maxLength?: number;
}) {
  const t = useT();
  return (
    <form className="glass-strong flex items-end gap-2 rounded-[22px] p-2 pr-2 pl-4" onSubmit={(e) => {
      e.preventDefault();
      if (!disabled) send(input);
    }}>
      <Textarea
        rows={1}
        value={input}
        maxLength={maxLength}
        onChange={(e) => setInput(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            if (!disabled) send(input);
          }
        }}
        placeholder={t("assistant.placeholder")}
        aria-label={t("assistant.placeholder")}
        className="max-h-40 min-h-10 flex-1 [field-sizing:content] border-transparent bg-transparent px-0 py-2 text-[15px] focus:border-transparent"
      />
      <Button type="submit" variant="primary" size="icon" disabled={!input.trim() || disabled} aria-label={t("assistant.send")} className="rounded-full">
        <ArrowUp weight="bold" />
      </Button>
    </form>
  );
}

function CloudChat({ notes }: { notes: Note[] }) {
  const [access, setAccess] = useState("");
  return <>
    <CloudConversation key={JSON.stringify(notes.map((note) => note.id))} notes={notes} access={access} setAccess={setAccess} />
    <CloudWeeklyReview notes={notes} access={access} />
  </>;
}

function CloudConversation({ notes, access, setAccess }: { notes: Note[]; access: string; setAccess: (value: string) => void }) {
  const t = useT();
  const locale = useLocale();
  const maskToken = globalThis.CSS?.supports("-webkit-text-security", "disc");
  const [input, setInput] = useState("");
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"access" | "limit" | "failed">();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || active.current || !access.trim()) return;
    const controller = new AbortController();
    active.current = controller;
    const makeMessage = (fields: Pick<ChatMessage, "role" | "content" | "actions">): ChatMessage => ({
      ...fields, id: uid(), createdAt: new Date().toISOString(), source: "model",
    });
    const next = [...chat, makeMessage({ role: "user", content: prompt })];
    setBusy(true);
    setError(undefined);
    try {
      const context = buildScope(useStore.getState(), cloudModules(useScope.getState()), dayKey());
      const response = await askModel(next, locale, access.trim(), controller.signal, notes, context);
      if (controller.signal.aborted) return;
      setChat([...next, makeMessage({ role: "assistant", content: response.content, actions: response.actions?.map((a) => ({ ...a, status: "proposed" })) })]);
      setInput("");
    } catch (error) {
      if (controller.signal.aborted) return;
      const code = error instanceof Error ? error.message : "";
      setError(code === "access" || code === "limit" ? code : "failed");
    } finally {
      active.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  };

  return (
    <>
      <Card className="space-y-3">
        <p className="text-sm text-fg-muted">{t("assistant.cloud.notice")}</p>
        <Field label={t("assistant.cloud.token")}>
          <Input
            type={maskToken ? "text" : "password"}
            className="[-webkit-text-security:disc]"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            maxLength={128}
            value={access}
            onChange={(e) => setAccess(e.target.value)}
          />
        </Field>
        {chat.length > 0 && <Button variant="ghost" onClick={() => { setChat([]); setInput(""); setError(undefined); }} disabled={busy}>{t("assistant.clear")}</Button>}
      </Card>
      <Transcript chat={chat} busy={busy} onAction={(id, index, status) => {
        const message = chat.find((m) => m.id === id);
        if (!message) return;
        const actions = changedActions(message, index, status);
        setChat((current) => current.map((m) => m.id === id ? { ...m, actions } : m));
      }} />
      {error && <p role="alert" className="text-sm text-danger">{t(`assistant.cloud.${error}`)}</p>}
      <div className="flex flex-wrap gap-2">
        <Button disabled={busy || !!input.trim()} onClick={() => setInput(t("assistant.cloud.planDraft"))}>
          <TreeStructure />
          {t("assistant.cloud.plan")}
        </Button>
        {notes.length > 0 && <>
          <Button disabled={busy || !access.trim()} onClick={() => void send(t("assistant.notes.summarize"))}>{t("assistant.notes.summarize")}</Button>
          <Button disabled={busy || !access.trim()} onClick={() => void send(t("assistant.notes.extract"))}>{t("assistant.notes.extract")}</Button>
        </>}
      </div>
      <Composer input={input} setInput={setInput} send={(value) => void send(value)} disabled={busy || !access.trim()} maxLength={CLOUD_MESSAGE_LIMIT} />
    </>
  );
}

function AssistantContent({ preselectedId }: { preselectedId: string | null }) {
  const positions = usePortfolio((s) => s.positions);
  const { quotes } = useQuotes(positions.map((p) => p.symbol));
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const chat = useStore((s) => s.chat);
  const notes = useStore((s) => s.notes);
  const [selectedIds, setSelectedIds] = useState<string[]>(() => preselectedId && notes.some((note) => note.id === preselectedId) ? [preselectedId] : []);
  const selectedNotes = selectedIds.flatMap((id) => notes.find((note) => note.id === id) ?? []);
  const { pushChat, updateChat, clearChat } = useStore.getState();
  const [input, setInput] = useState("");
  const [cloudAvailable, setCloudAvailable] = useState(false);
  const [cloud, setCloud] = useState(false);

  useEffect(() => {
    loadScope();
    const controller = new AbortController();
    void isAssistantConfigured(controller.signal).then((configured) => {
      if (!controller.signal.aborted) setCloudAvailable(configured);
    });
    return () => controller.abort();
  }, []);

  const send = (text: string) => {
    const prompt = text.trim();
    if (!prompt) return;
    setCloud(false);
    setInput("");
    pushChat({ role: "user", content: prompt });
    const state = useStore.getState();
    const { read } = useScope.getState();
    const sections = buildScope(state, readable(useScope.getState()), today);
    const workspace = {
      ...state, tasks: read.tasks ? state.tasks : [], notes: read.notes ? state.notes : [], habits: read.habits ? state.habits : [],
      finance: read.finance ? readFinanceBackup() : undefined, focus: readFocusHistory(), quotes,
    };
    const reply = selectedNotes.length ? noteContextReply(selectedNotes, prompt, locale)
      : scopedReply(prompt, sections, today, locale, state.budget.currency, detectIntent(prompt).intent !== "help") ?? localReply(prompt, workspace, today, locale);
    pushChat({ role: "assistant", content: reply.content, actions: reply.actions?.map((a) => ({ ...a, status: "proposed" })), source: "local" });
  };

  // A question typed into Spotlight (`? …`) arrives here and is sent once.
  const pending = useUI((s) => s.pendingPrompt);
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });
  useEffect(() => {
    // Take the prompt from the store, not the render: a repeated effect run must find it already taken.
    const prompt = useUI.getState().pendingPrompt;
    if (!prompt) return;
    useUI.getState().askAssistant(null);
    void sendRef.current(prompt);
  }, [pending]);

  return (
    <Page
      title={t("nav.assistant")}
      subtitle={t("assistant.subtitle")}
      actions={
        !cloud && chat.length > 0 ? (
          <Button variant="ghost" onClick={clearChat}>
            <Trash />
            <span className="hidden sm:inline">{t("assistant.clear")}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="mx-auto flex min-w-0 max-w-3xl flex-col gap-4 pb-36 lg:pb-28">
        <div className="flex flex-wrap items-center gap-3">
          {cloudAvailable && <Button aria-pressed={cloud} onClick={() => setCloud(!cloud)}>{t("assistant.cloud.mode")}</Button>}
          <Link className="text-sm font-medium text-accent-text underline underline-offset-4" href="/assistant/client-reports" prefetch={false}>{t("reports.title")}</Link>
        </div>
        <ScopePicker cloud={cloud} />
        <NotesContextPicker notes={notes} selected={selectedNotes} onChange={setSelectedIds} cloud={cloud} />
        {cloud ? <CloudChat notes={selectedNotes} /> : <>
        {chat.length === 0 && (
          <Card className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="grid size-14 place-items-center rounded-[20px] bg-accent-soft text-accent-text">
              <Sparkle className="size-7" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight">{t("assistant.welcome")}</h2>
            <p className="max-w-md text-sm text-fg-muted">{t("assistant.welcomeHint")}</p>
          </Card>
        )}

        <Transcript chat={chat} onAction={(id, index, status) => {
          const message = useStore.getState().chat.find((m) => m.id === id);
          if (message) updateChat(id, { actions: changedActions(message, index, status) });
        }} />

        <div className="sticky bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom)+18px)] z-10 flex flex-col gap-2 lg:bottom-4">
          <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {selectedNotes.length > 0 ? <>
              <Button onClick={() => send(t("assistant.notes.summarize"))}>{t("assistant.notes.summarize")}</Button>
              <Button onClick={() => send(t("assistant.notes.extract"))}>{t("assistant.notes.extract")}</Button>
            </> : PROMPTS.map((p) => (
              <button key={p.label} type="button" onClick={() => (p.label === "assistant.prompt.breakdown" ? setInput(t(p.prompt)) : void send(t(p.prompt)))} className="glass flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-fg hover:bg-glass-strong">
                <p.icon className="size-3.5 text-accent-text" />
                {t(p.label)}
              </button>
            ))}
          </div>
          <Composer input={input} setInput={setInput} send={send} />
        </div>
        </>}
      </div>
    </Page>
  );
}

export function AssistantView() {
  const params = useSearchParams();
  const noteId = params.get("note");
  return <AssistantContent key={noteId ?? ""} preselectedId={noteId} />;
}
