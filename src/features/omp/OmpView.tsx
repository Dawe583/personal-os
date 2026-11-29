"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { ArrowUp, Eye, LinkBreak, LinkSimple, Play, Stop, TerminalWindow, UsersThree, Warning } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, ProgressBar, ProgressRing, Textarea } from "@/components/ui/primitives";
import { useT, type TFunction } from "@/lib/i18n";
import { CollabClient, type CollabPhase, type CollabSnapshot } from "@/lib/omp/client";
import { parseCollabLink } from "@/lib/omp/link";
import type { AssistantContent, CollabUiRequest, SessionEntry, WireMessage } from "@/lib/omp/wire";
import { rise, spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { readOmpPrefs, writeOmpPrefs, type OmpPrefs } from "./storage";

const MAX_RENDERED_ENTRIES = 200;
const PHASE_COLORS: Record<CollabPhase, string> = {
  connecting: "var(--warning)",
  waiting: "var(--warning)",
  live: "var(--success)",
  reconnecting: "var(--warning)",
  ended: "var(--danger)",
};

const subscribeNever = () => () => {};
const fade = { initial: { opacity: 0, y: -4 }, animate: { opacity: 1, y: 0 }, exit: { opacity: 0, y: -4 }, transition: spring.gentle } as const;

function PhaseDot({ phase }: { phase: CollabPhase }) {
  const reduce = useReducedMotion();
  const busy = phase !== "ended" && phase !== "live";
  return (
    <span aria-hidden className="relative inline-flex size-2">
      {phase !== "ended" && !reduce && <motion.span className="absolute inset-0 rounded-full" style={{ background: PHASE_COLORS[phase] }} animate={{ scale: [1, 2.4], opacity: [0.6, 0] }} transition={{ duration: busy ? 0.9 : 1.8, repeat: Infinity, ease: "easeOut" }} />}
      <span className="relative size-2 rounded-full" style={{ background: PHASE_COLORS[phase] }} />
    </span>
  );
}

function WorkingDots() {
  const reduce = useReducedMotion();
  return (
    <span aria-hidden className="inline-flex gap-1">
      {[0, 1, 2].map((i) => <motion.span key={i} className="size-1.5 rounded-full bg-fg-muted" animate={reduce ? undefined : { y: [0, -3, 0], opacity: [0.4, 1, 0.4] }} transition={{ duration: 0.9, repeat: Infinity, delay: i * 0.15 }} />)}
    </span>
  );
}

export function OmpView() {
  const t = useT();
  const [client, setClient] = useState<CollabClient | null>(null);
  const mounted = useSyncExternalStore(subscribeNever, () => true, () => false);

  const connect = (prefs: OmpPrefs) => {
    writeOmpPrefs(prefs);
    setClient(new CollabClient(prefs.link, prefs.name.trim() || "Personal OS"));
  };

  return (
    <Page title={t("omp.title")} subtitle={t("omp.subtitle")} actions={client && <Button onClick={() => setClient(null)}><LinkBreak />{t("omp.disconnect")}</Button>}>
      {client ? <Session client={client} onReconnect={() => client.connect()} /> : mounted && <ConnectForm onConnect={connect} />}
    </Page>
  );
}

function ConnectForm({ onConnect }: { onConnect: (prefs: OmpPrefs) => void }) {
  const t = useT();
  const [prefs, setPrefs] = useState<OmpPrefs>(readOmpPrefs);
  const [touched, setTouched] = useState(false);
  const parsed = useMemo(() => parseCollabLink(prefs.link), [prefs.link]);
  const invalid = touched && prefs.link.trim() !== "" && !parsed;

  return (
    <Card className="mx-auto flex max-w-2xl flex-col gap-4 sm:p-7">
      <div className="mb-2 flex items-center gap-4 border-b border-hairline pb-6">
        <span aria-hidden className="module-tile grid size-14 shrink-0 place-items-center rounded-2xl"><TerminalWindow weight="duotone" className="size-7" /></span>
        <div><h2 className="text-lg font-semibold tracking-tight">{t("omp.introTitle")}</h2><p className="mt-1 text-sm text-fg-muted">{t("omp.introHint")}</p></div>
      </div>
      <CardHeader title={t("omp.connect")} icon={<LinkSimple />} />
      <form className="flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        setTouched(true);
        if (parsed) onConnect(prefs);
      }}>
        <Field label={t("omp.link")}>
          <Textarea
            rows={3}
            value={prefs.link}
            onChange={(e) => setPrefs({ ...prefs, link: e.target.value })}
            onBlur={() => setTouched(true)}
            placeholder={t("omp.linkPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={invalid}
            className="font-mono text-[13px] [overflow-wrap:anywhere]"
          />
        </Field>
        <AnimatePresence initial={false}>
        {invalid && <motion.p key="invalid" {...fade} role="alert" className="flex items-center gap-1.5 text-sm text-danger"><Warning />{t("omp.linkInvalid")}</motion.p>}
        {parsed && (
          <motion.div key="parsed" {...fade} className="flex flex-wrap items-center gap-2">
            <Badge>{parsed.writeToken ? <TerminalWindow /> : <Eye />}{t(parsed.writeToken ? "omp.access.full" : "omp.access.view")}</Badge>
            <Badge className="font-mono">{new URL(parsed.wsUrl).host}</Badge>
          </motion.div>
        )}
        </AnimatePresence>
        <Field label={t("omp.name")}>
          <Input value={prefs.name} onChange={(e) => setPrefs({ ...prefs, name: e.target.value })} placeholder="Personal OS" maxLength={40} />
        </Field>
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          <input type="checkbox" checked={prefs.remember} onChange={(e) => setPrefs({ ...prefs, remember: e.target.checked })} className="size-4 accent-(--accent)" />
          {t("omp.remember")}
        </label>
        <p className="text-[13px] text-fg-subtle">{t("omp.help")}</p>
        <Button type="submit" variant="primary" className="self-start" disabled={!prefs.link.trim()}>
          <LinkSimple />
          {t("omp.connect")}
        </Button>
      </form>
    </Card>
  );
}

function Session({ client, onReconnect }: { client: CollabClient; onReconnect: () => void }) {
  const t = useT();
  const snap = useSyncExternalStore(client.subscribe, client.getSnapshot, client.getSnapshot);
  useEffect(() => {
    client.connect();
    return () => client.close();
  }, [client]);
  const percent = snap.state?.contextUsage?.percent;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]">
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge color={PHASE_COLORS[snap.phase]}><PhaseDot phase={snap.phase} />{t(`omp.phase.${snap.phase}`)}</Badge>
          <Badge>{snap.readOnly ? <Eye /> : <TerminalWindow />}{t(snap.readOnly ? "omp.access.view" : "omp.access.full")}</Badge>
          {snap.state?.model && <Badge>{snap.state.model.name}</Badge>}
          {snap.state && snap.state.queuedMessageCount > 0 && <Badge>{t("omp.queued", { count: snap.state.queuedMessageCount })}</Badge>}
        </div>
        {snap.phase === "ended" && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm">{t("omp.ended", { reason: snap.endedReason ?? "" })}</p>
            <Button size="sm" onClick={onReconnect}>{t("omp.reconnect")}</Button>
          </Card>
        )}
        {snap.loading && (
          <div className="flex flex-col gap-2 text-sm text-fg-muted">
            {t("omp.loading", snap.loading)}
            <ProgressBar label={t("omp.loading", snap.loading)} value={snap.loading.total ? snap.loading.received / snap.loading.total : 0} />
          </div>
        )}
        <Transcript snap={snap} />
        {snap.notices.map((n) => (
          <p key={n.id} role={n.level === "error" ? "alert" : "status"} className={cn("flex items-center gap-1.5 text-sm", n.level === "error" ? "text-danger" : "text-fg-muted")}><Warning />{n.message}</p>
        ))}
        {snap.uiRequest && !snap.readOnly && <UiRequest key={snap.uiRequest.reqId} request={snap.uiRequest} client={client} />}
        {snap.readOnly ? <p className="text-sm text-fg-muted">{t("omp.readOnlyHint")}</p> : <Composer client={client} snap={snap} />}
      </div>
      <aside className="flex min-w-0 flex-col gap-4">
        <Card className="flex flex-col gap-3">
          <CardHeader title={snap.state?.sessionName ?? snap.header?.title ?? t("omp.title")} icon={<TerminalWindow />} />
          {snap.state?.cwd && <p className="font-mono text-[12px] text-fg-muted [overflow-wrap:anywhere]">{snap.state.cwd}</p>}
          {typeof percent === "number" && (
            <div className="flex items-center gap-3 text-[12px] text-fg-muted" data-testid="omp-context">
              <ProgressRing size={44} stroke={5} value={percent / 100} color={percent >= 90 ? "var(--danger)" : percent >= 70 ? "var(--warning)" : "var(--accent)"} label={t("omp.context", { percent: Math.round(percent) })}>
                <span className="tabular text-[11px] font-semibold text-fg">{Math.round(percent)}</span>
              </ProgressRing>
              {t("omp.context", { percent: Math.round(percent) })}
            </div>
          )}
        </Card>
        {snap.state && snap.state.participants.length > 0 && (
          <Card className="flex flex-col gap-2">
            <CardHeader title={t("omp.participants")} icon={<UsersThree />} />
            {snap.state.participants.map((p, i) => (
              <p key={`${p.name}-${i}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{p.name}</span>
                <span className="text-[12px] text-fg-subtle">{p.role}{p.readOnly ? ` · ${t("omp.access.view")}` : ""}</span>
              </p>
            ))}
          </Card>
        )}
        {snap.agents.length > 1 && (
          <Card className="flex flex-col gap-2">
            <CardHeader title={t("omp.agents")} icon={<TerminalWindow />} />
            {snap.agents.map((a) => (
              <p key={a.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate">{a.displayName}</span>
                <span className="text-[12px] text-fg-subtle">{a.status}</span>
              </p>
            ))}
          </Card>
        )}
      </aside>
    </div>
  );
}

function textOf(content: string | readonly { type: string; text?: string }[]): string {
  return typeof content === "string" ? content : content.map((c) => (c.type === "text" ? c.text ?? "" : "")).join("");
}

function AssistantBody({ content, t }: { content: readonly AssistantContent[]; t: TFunction }) {
  return (
    <>
      {content.map((c, i) => {
        if (c.type === "text" && c.text.trim()) return <div key={i} className="prose-note"><Markdown remarkPlugins={[remarkGfm]} disallowedElements={["img"]}>{c.text}</Markdown></div>;
        if (c.type === "toolCall") return <Badge key={i} className="self-start font-mono">{t("omp.tool", { name: c.intent ?? c.name })}</Badge>;
        return null;
      })}
    </>
  );
}

function MessageView({ message, t }: { message: WireMessage; t: TFunction }) {
  if (message.role === "user") {
    if (message.synthetic) return null;
    return <div className="ml-auto max-w-[85%] rounded-[20px] rounded-br-md bg-accent bg-[linear-gradient(180deg,rgb(255_255_255/0.14),transparent)] px-4 py-2.5 text-[14.5px] shadow-accent whitespace-pre-wrap text-accent-fg [overflow-wrap:anywhere]">{textOf(message.content)}</div>;
  }
  if (message.role === "assistant") {
    if (!message.content.some((c) => (c.type === "text" && c.text.trim()) || c.type === "toolCall") && !message.errorMessage) return null;
    return (
      <Card className="mr-auto flex max-w-full min-w-0 flex-col gap-2 rounded-bl-md px-4 py-3.5 [overflow-wrap:anywhere]">
        <AssistantBody content={message.content} t={t} />
        {message.errorMessage && <p className="text-sm text-danger">{message.errorMessage}</p>}
      </Card>
    );
  }
  if (message.role === "toolResult" && message.isError) return <p className="text-[12px] text-danger">{t("omp.toolFailed", { name: message.toolName })}</p>;
  return null;
}

function EntryView({ entry, t }: { entry: SessionEntry; t: TFunction }) {
  if (entry.type === "message" && "message" in entry) return <MessageView message={entry.message} t={t} />;
  if (entry.type === "custom_message" && "display" in entry && entry.display) {
    return <p className="rounded-xl bg-fill px-3 py-2 text-sm whitespace-pre-wrap text-fg-muted">{entry.details?.from ? `${entry.details.from}: ` : ""}{textOf(entry.content)}</p>;
  }
  if (entry.type === "compaction" && "summary" in entry) return <p className="text-center text-[12px] text-fg-subtle">{t("omp.compaction")}</p>;
  return null;
}

function Transcript({ snap }: { snap: CollabSnapshot }) {
  const t = useT();
  const endRef = useRef<HTMLDivElement>(null);
  const entries = snap.entries.slice(-MAX_RENDERED_ENTRIES);
  const streamText = snap.stream?.content.map((c) => (c.type === "text" ? c.text : "")).join("").length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [entries.length, streamText, snap.tools.length]);

  if (!entries.length && !snap.stream && snap.phase === "live" && !snap.loading) {
    return <EmptyState icon={<TerminalWindow />} title={t("omp.empty")} />;
  }
  return (
    <div className="flex flex-col gap-3" aria-live="polite">
      <AnimatePresence initial={false}>
        {entries.map((entry) => <motion.div key={entry.id} variants={rise} initial="hidden" animate="show" className="flex flex-col empty:hidden"><EntryView entry={entry} t={t} /></motion.div>)}
        {snap.tools.map((tool) => <motion.div key={tool.id} {...fade} className="self-start"><Badge className="font-mono">{t("omp.tool", { name: tool.intent ?? tool.name })}…</Badge></motion.div>)}
      </AnimatePresence>
      {snap.stream && <MessageView message={snap.stream} t={t} />}
      {snap.working && <p className="flex items-center gap-2 text-sm text-fg-muted"><WorkingDots />{t("omp.working")}</p>}
      <div ref={endRef} />
    </div>
  );
}

function UiRequest({ request, client }: { request: CollabUiRequest; client: CollabClient }) {
  const t = useT();
  const [text, setText] = useState(request.kind === "editor" ? request.prefill ?? "" : "");
  return (
    <Card strong className="flex flex-col gap-3">
      <p className="text-[12px] font-medium text-fg-subtle">{t("omp.dialog")}</p>
      <p className="text-[15px] font-medium whitespace-pre-wrap">{request.title}</p>
      {request.kind === "select" ? (
        <div className="flex flex-col gap-2">
          {request.helpText && <p className="text-sm text-fg-muted">{request.helpText}</p>}
          {request.options.map((option) => {
            const label = typeof option === "string" ? option : option.label;
            return (
              <Button key={label} className="h-auto justify-start py-2 text-left whitespace-normal" onClick={() => client.sendUiResponse(request.reqId, label)}>
                <span className="flex flex-col">
                  {label}
                  {typeof option !== "string" && option.description && <span className="text-[12px] text-fg-muted">{option.description}</span>}
                </span>
              </Button>
            );
          })}
        </div>
      ) : (
        <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} />
      )}
      <div className="flex gap-2">
        {request.kind === "editor" && <Button variant="primary" size="sm" onClick={() => client.sendUiResponse(request.reqId, text)}>{t("omp.dialogSubmit")}</Button>}
        <Button size="sm" onClick={() => client.sendUiResponse(request.reqId)}>{t("omp.dialogCancel")}</Button>
      </div>
    </Card>
  );
}

function Composer({ client, snap }: { client: CollabClient; snap: CollabSnapshot }) {
  const t = useT();
  const [input, setInput] = useState("");
  const live = snap.phase === "live";
  const send = () => {
    if (client.sendPrompt(input, snap.working)) setInput("");
  };
  return (
    <div className="flex flex-col gap-2">
      <form className="glass-strong flex items-end gap-2 rounded-[22px] p-2 pl-4" onSubmit={(e) => {
        e.preventDefault();
        send();
      }}>
        <Textarea
          rows={1}
          value={input}
          disabled={!live}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          placeholder={t("omp.placeholder")}
          aria-label={t("omp.placeholder")}
          className="max-h-40 min-h-10 flex-1 [field-sizing:content] border-transparent bg-transparent px-0 py-2 text-[15px] focus:border-transparent"
        />
        <Button type="submit" variant="primary" size="icon" disabled={!live || !input.trim()} aria-label={snap.working ? t("omp.queue") : t("omp.send")} title={snap.working ? t("omp.queue") : t("omp.send")} className="rounded-full">
          <ArrowUp weight="bold" />
        </Button>
      </form>
      <div className="flex flex-wrap gap-2">
        {snap.working ? (
          <Button size="sm" disabled={!live || snap.state?.isAborting} onClick={() => client.sendAbort()}><Stop />{t("omp.stop")}</Button>
        ) : (
          <Button size="sm" disabled={!live} onClick={() => client.sendResume()}><Play />{t("omp.resume")}</Button>
        )}
      </div>
    </div>
  );
}
