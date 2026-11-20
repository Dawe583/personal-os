"use client";
import { readFinanceBackup, usePortfolio } from "@/features/finance/portfolioState";
import { useQuotes } from "@/features/finance/useMarket";
import { readFocusHistory } from "@/features/focus/state";

import { ArrowUp, CalendarCheck, Check, CheckSquareOffset, Cpu, FileText, Sparkle, Trash, Tray, TreeStructure, Trophy, X } from "@phosphor-icons/react";
import { useEffect, useRef, useState } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, Textarea } from "@/components/ui/primitives";
import { buildContext, localReply, type AssistantReply } from "@/lib/assistant";
import { isAssistantConfigured } from "@/lib/assistant-client";
import { formatDue } from "@/lib/format";
import { useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import type { MessageKey } from "@/lib/locales/en";
import { useStore } from "@/lib/store";
import { useUI } from "@/lib/ui";
import type { ChatAction, ChatMessage } from "@/lib/types";
import { cn } from "@/lib/utils";

const PROMPTS: { label: MessageKey; prompt: MessageKey; icon: typeof Sparkle }[] = [
  { label: "assistant.prompt.finance", prompt: "assistant.prompt.finance.text", icon: Sparkle },
  { label: "assistant.prompt.summary", prompt: "assistant.prompt.summary.text", icon: CalendarCheck },
  { label: "assistant.prompt.triage", prompt: "assistant.prompt.triage.text", icon: Tray },
  { label: "assistant.prompt.breakdown", prompt: "assistant.prompt.breakdown.text", icon: TreeStructure },
  { label: "assistant.prompt.week", prompt: "assistant.prompt.week.text", icon: Trophy },
];

async function askModel(history: ChatMessage[], context: string, locale: string): Promise<AssistantReply | null> {
  try {
    const res = await fetch("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ locale, context, messages: history.map((m) => ({ role: m.role, content: m.content })) }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { reply?: string; actions?: ChatAction[] };
    return data.reply ? { content: data.reply, actions: data.actions } : null;
  } catch {
    return null;
  }
}

function ActionCard({ action, onApply, onDismiss }: { action: ChatAction; onApply: () => void; onDismiss: () => void }) {
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const status = action.status ?? "proposed";
  const project = useStore((s) => s.projects.find((p) => p.id === action.projectId));
  const Icon = action.type === "add_note" ? FileText : CheckSquareOffset;
  return (
    <div className={cn("glass-soft flex flex-wrap items-center gap-3 rounded-2xl py-2 pr-2 pl-3.5", status === "dismissed" && "opacity-50")}>
      <Icon className="size-4 shrink-0 text-fg-muted" />
      <div className="min-w-0 flex-1">
        <p className={cn("text-[14px] font-medium [overflow-wrap:anywhere]", status === "dismissed" && "line-through")}>{action.title}</p>
        <p className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
          {action.type === "add_note" ? t("assistant.action.note") : t("assistant.action.task")}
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
            <Markdown remarkPlugins={[remarkGfm]}>{action.body}</Markdown>
          </div>
        </div>
      )}
    </div>
  );
}

export function AssistantView() {
  const positions = usePortfolio((s) => s.positions);
  const { quotes } = useQuotes(positions.map((p) => p.symbol));
  const t = useT();
  const locale = useLocale();
  const today = useToday();
  const chat = useStore((s) => s.chat);
  const { pushChat, updateChat, clearChat, addTask, addNote } = useStore.getState();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [chat.length, busy]);

  const send = async (text: string) => {
    const prompt = text.trim();
    if (!prompt || busy) return;
    setInput("");
    pushChat({ role: "user", content: prompt });
    setBusy(true);
    const state = useStore.getState();
    const fromModel = await isAssistantConfigured() ? await askModel(state.chat, buildContext(state, today), locale) : null;
    const reply = fromModel ?? localReply(prompt, { ...state, finance: readFinanceBackup(), focus: readFocusHistory(), quotes }, today, locale);
    pushChat({ role: "assistant", content: reply.content, actions: reply.actions?.map((a) => ({ ...a, status: "proposed" })), source: fromModel ? "model" : "local" });
    setBusy(false);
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

  const setAction = (message: ChatMessage, index: number, status: ChatAction["status"]) => {
    const action = message.actions?.[index];
    if (!action || action.status !== "proposed") return;
    if (status === "applied") {
      if (action.type === "add_task" && action.title) addTask({ title: action.title, due: action.due, priority: action.priority, projectId: action.projectId });
      if (action.type === "add_note" && action.title) addNote({ title: action.title, body: action.body ?? "" });
    }
    updateChat(message.id, { actions: message.actions!.map((a, i) => (i === index ? { ...a, status } : a)) });
  };

  return (
    <Page
      title={t("nav.assistant")}
      subtitle={t("assistant.subtitle")}
      actions={
        chat.length > 0 ? (
          <Button variant="ghost" onClick={clearChat}>
            <Trash />
            <span className="hidden sm:inline">{t("assistant.clear")}</span>
          </Button>
        ) : undefined
      }
    >
      <div className="mx-auto flex min-w-0 max-w-3xl flex-col gap-4">
        {chat.length === 0 && (
          <Card className="flex flex-col items-center gap-3 py-10 text-center">
            <div className="grid size-14 place-items-center rounded-[20px] bg-accent-soft text-accent-text">
              <Sparkle className="size-7" />
            </div>
            <h2 className="text-xl font-semibold tracking-tight">{t("assistant.welcome")}</h2>
            <p className="max-w-md text-sm text-fg-muted">{t("assistant.welcomeHint")}</p>
          </Card>
        )}

        <div className="flex flex-col gap-3" aria-live="polite">
          {chat.map((m) =>
            m.role === "user" ? (
              <div key={m.id} className="ml-auto min-w-0 max-w-[85%] rounded-[20px] rounded-br-md bg-accent px-4 py-2.5 text-[14.5px] whitespace-pre-wrap text-accent-fg [overflow-wrap:anywhere]">
                {m.content}
              </div>
            ) : (
              <Card key={m.id} className="mr-auto flex min-w-0 max-w-full flex-col gap-3 rounded-bl-md px-4 py-3.5 [overflow-wrap:anywhere] sm:max-w-[92%]">
                <div className="prose-note">
                  <Markdown remarkPlugins={[remarkGfm]}>{m.content}</Markdown>
                </div>
                {m.actions?.map((a, i) => <ActionCard key={i} action={a} onApply={() => setAction(m, i, "applied")} onDismiss={() => setAction(m, i, "dismissed")} />)}
                {m.actions && m.actions.filter((a) => a.status === "proposed").length > 1 && (
                  <Button size="sm" className="self-start" onClick={() => m.actions!.forEach((_, i) => setAction(useStore.getState().chat.find((x) => x.id === m.id)!, i, "applied"))}>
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
          {busy && (
            <Card className="mr-auto flex items-center gap-1.5 px-4 py-4" aria-label={t("assistant.thinking")}>
              {[0, 1, 2].map((i) => (
                <span key={i} className="size-1.5 animate-bounce rounded-full bg-fg-subtle" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </Card>
          )}
          <div ref={endRef} />
        </div>

        <div className="sticky bottom-[calc(var(--dock-h)+env(safe-area-inset-bottom)+18px)] z-10 flex flex-col gap-2 lg:bottom-4">
          <div className="scrollbar-none -mx-4 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0">
            {PROMPTS.map((p) => (
              <button key={p.label} type="button" onClick={() => (p.label === "assistant.prompt.breakdown" ? setInput(t(p.prompt)) : void send(t(p.prompt)))} className="glass flex h-9 shrink-0 items-center gap-2 rounded-full px-3.5 text-[13px] font-medium text-fg hover:bg-glass-strong">
                <p.icon className="size-3.5 text-accent-text" />
                {t(p.label)}
              </button>
            ))}
          </div>
          <form
            className="glass-strong flex items-end gap-2 rounded-[22px] p-2 pr-2 pl-4"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <Textarea
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder={t("assistant.placeholder")}
              aria-label={t("assistant.placeholder")}
              className="max-h-40 min-h-10 flex-1 [field-sizing:content] border-transparent bg-transparent px-0 py-2 text-[15px] focus:border-transparent"
            />
            <Button type="submit" variant="primary" size="icon" disabled={!input.trim() || busy} aria-label={t("assistant.send")} className="rounded-full">
              <ArrowUp weight="bold" />
            </Button>
          </form>
        </div>
      </div>
    </Page>
  );
}
