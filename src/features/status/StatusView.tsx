"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowSquareOut, ArrowsClockwise, Globe, GithubLogo, PencilSimple, Plus, Pulse, PushPin, Rocket, Timer, Trash, WarningCircle, WifiSlash } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { Dialog } from "@/components/ui/overlays";
import { AnimatedNumber, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Segmented, Stat, Stagger } from "@/components/ui/primitives";
import { formatNumber, formatRelativeTime } from "@/lib/format";
import { useOnline } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { cachedDeploys, DEPLOYS_TTL, fetchDeploys, probe } from "@/lib/sites-client";
import { buckets, incidents, isDue, latency, nameFromUrl, normalizeUrl, overall, repoFromInput, siteState, uptime, type Bucket, type Deploy, type Site, type SiteState } from "@/lib/sites";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Range = "24h" | "7d" | "30d";
const RANGES: Record<Range, { count: number; hours: number }> = { "24h": { count: 24, hours: 1 }, "7d": { count: 28, hours: 6 }, "30d": { count: 30, hours: 24 } };
const TONE: Record<SiteState, string> = { up: "var(--green, #34c759)", slow: "var(--orange, #ff9f0a)", down: "var(--red, #ff3b30)", unknown: "var(--fg-subtle)" };
const DEPLOY_TONE: Record<Deploy["state"], string> = { success: TONE.up, failure: TONE.down, error: TONE.down, pending: TONE.slow, in_progress: "var(--accent)", queued: TONE.slow, inactive: TONE.unknown };
const DAY = 86_400_000;
const host = (url: string) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");

function bucketColor(b: Bucket) {
  if (b.uptime === undefined) return "var(--fill-strong)";
  if (b.uptime >= 0.999) return TONE.up;
  if (b.uptime >= 0.95) return TONE.slow;
  return TONE.down;
}

function Dot({ state, size = 10 }: { state: SiteState; size?: number }) {
  return (
    <span className="relative inline-grid shrink-0 place-items-center" style={{ width: size, height: size }} aria-hidden>
      {state !== "unknown" && <span className="absolute inset-0 animate-ping rounded-full opacity-40" style={{ background: TONE[state], animationDuration: state === "down" ? "1.1s" : "2.4s" }} />}
      <span className="relative rounded-full" style={{ width: size, height: size, background: TONE[state], boxShadow: `0 0 0 3px color-mix(in oklab, ${TONE[state]} 22%, transparent)` }} />
    </span>
  );
}

function Strip({ data, label, className }: { data: Bucket[]; label: (b: Bucket) => string; className?: string }) {
  return (
    <div className={cn("flex h-8 items-end gap-[3px]", className)} data-testid="status-strip">
      {data.map((b, i) => (
        <motion.span
          key={b.start}
          title={label(b)}
          initial={{ scaleY: 0.2, opacity: 0 }}
          animate={{ scaleY: 1, opacity: 1 }}
          transition={{ delay: i * 0.012, type: "spring", stiffness: 260, damping: 22 }}
          className="h-full min-w-[3px] flex-1 origin-bottom rounded-[3px]"
          style={{ background: bucketColor(b) }}
        />
      ))}
    </div>
  );
}

/** Response time over the buckets as an area chart. */
function LatencyChart({ data }: { data: Bucket[] }) {
  const xy = data.flatMap((b, i) => (b.avgMs === undefined ? [] : [[i, b.avgMs] as const]));
  if (xy.length < 2) return <div className="grid h-36 place-items-center rounded-xl bg-fill text-sm text-fg-subtle">—</div>;
  const max = Math.max(...xy.map(([, y]) => y)) * 1.15;
  const w = 600, h = 140;
  const pts = xy.map(([x, y]) => [(x / Math.max(1, data.length - 1)) * w, h - (y / max) * (h - 8)] as const);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
  const area = `${line} L${pts.at(-1)![0].toFixed(1)},${h} L${pts[0][0].toFixed(1)},${h} Z`;
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className="h-36 w-full overflow-visible" aria-hidden>
      <defs>
        <linearGradient id="st-lat" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity="0.35" /><stop offset="100%" stopColor="var(--accent)" stopOpacity="0" /></linearGradient>
      </defs>
      {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={w} y1={h * f} y2={h * f} stroke="var(--hairline)" strokeDasharray="3 5" vectorEffect="non-scaling-stroke" />)}
      <motion.path d={area} fill="url(#st-lat)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.6 }} />
      <motion.path d={line} fill="none" stroke="var(--accent)" strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 0.9, ease: "easeOut" }} />
    </svg>
  );
}

function SiteDialog({ site, onClose }: { site?: Site; onClose: () => void }) {
  const t = useT();
  const saveSite = useStore((s) => s.saveSite);
  const [url, setUrl] = useState(site?.url ?? "");
  const [name, setName] = useState(site?.name ?? "");
  const [repo, setRepo] = useState(site?.repo ?? "");
  const [error, setError] = useState<string>();
  const clean = normalizeUrl(url);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!clean) return setError(t("st.invalidUrl"));
    const r = repo.trim() ? repoFromInput(repo) : undefined;
    if (repo.trim() && !r) return setError(t("st.invalidRepo"));
    const saved = saveSite({ ...(site ? { id: site.id } : {}), url: clean, name: name.trim() || nameFromUrl(clean), pinned: site?.pinned ?? false, ...(r ? { repo: r } : {}) });
    if (!saved) return setError(t("st.invalidUrl"));
    toast.success(t("st.saved"));
    onClose();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()} title={site ? t("st.edit") : t("st.add")}>
      <form onSubmit={submit} className="space-y-3" data-testid="site-editor">
        <Field label={t("st.url")}><Input aria-label={t("st.url")} value={url} onChange={(e) => { setUrl(e.target.value); setError(undefined); }} placeholder="https://example.com" inputMode="url" autoFocus autoComplete="off" /></Field>
        <Field label={t("st.name")}><Input aria-label={t("st.name")} value={name} onChange={(e) => setName(e.target.value)} placeholder={clean ? nameFromUrl(clean) : "example.com"} maxLength={80} /></Field>
        <Field label={t("st.repo")}><Input aria-label={t("st.repo")} value={repo} onChange={(e) => { setRepo(e.target.value); setError(undefined); }} placeholder="owner/repo" autoComplete="off" /></Field>
        <p className="text-xs text-fg-subtle">{t("st.repoHint")}</p>
        <AnimatePresence>{error && <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} role="alert" className="flex items-center gap-1.5 text-sm text-danger"><WarningCircle className="size-4" />{error}</motion.p>}</AnimatePresence>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onPress={onClose}>{t("common.cancel")}</Button>
          <Button variant="primary" type="submit">{t("common.save")}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Deploys({ repo, refresh }: { repo?: string; refresh: number }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const [result, setResult] = useState<{ deploys?: Deploy[]; error?: boolean }>(() => (repo ? { deploys: cachedDeploys(repo)?.deploys } : {}));
  useEffect(() => {
    if (!repo || !online) return;
    let live = true;
    const load = (force: boolean) => fetchDeploys(repo, force).then((r) => { if (live) setResult({ deploys: r.deploys }); }, (e: Error) => { if (live) setResult({ error: true, deploys: e.message === "not-found" ? undefined : cachedDeploys(repo)?.deploys }); });
    void load(refresh > 0);
    const id = window.setInterval(() => void load(false), DEPLOYS_TTL);
    return () => { live = false; window.clearInterval(id); };
  }, [repo, online, refresh]);
  if (!repo) return <EmptyState icon={<GithubLogo />} title={t("st.noRepo")} />;
  if (!result.deploys) return result.error || !online ? <EmptyState icon={<WarningCircle />} title={t("st.deployErr")} /> : <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-fill" />)}</div>;
  if (!result.deploys.length) return <EmptyState icon={<Rocket />} title={t("st.noDeploys")} />;
  return (
    <ol className="relative space-y-1 before:absolute before:top-4 before:bottom-4 before:left-[11px] before:w-px before:bg-hairline" data-testid="deploys">
      {result.deploys.map((d, i) => (
        <motion.li key={d.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.04 }} className="relative flex items-center gap-3 rounded-xl py-2 pr-2">
          <span className="relative z-10 grid size-6 shrink-0 place-items-center rounded-full bg-bg-elevated ring-1 ring-hairline"><span className={cn("size-2.5 rounded-full", d.state === "in_progress" && "animate-pulse")} style={{ background: DEPLOY_TONE[d.state] }} /></span>
          <div className="min-w-0 flex-1">
            <p className="flex min-w-0 items-center gap-2 text-sm font-medium"><span className="truncate">{d.environment}</span><Badge color={DEPLOY_TONE[d.state]}>{t(`st.deploy.${d.state}`)}</Badge></p>
            <p className="truncate text-xs text-fg-subtle"><span className="font-mono">{d.sha}</span>{d.ref && ` · ${d.ref}`}{d.createdAt && ` · ${formatRelativeTime(locale, d.createdAt)}`}{d.creator && ` · ${d.creator}`}</p>
          </div>
          {d.url && <a href={d.url} target="_blank" rel="noreferrer" aria-label={t("st.visit")} className="grid size-8 place-items-center rounded-full text-fg-muted hover:bg-fill hover:text-fg"><ArrowSquareOut className="size-4" /></a>}
        </motion.li>
      ))}
    </ol>
  );
}

function Detail({ site, range, now, onEdit, checking, onCheck }: { site: Site; range: Range; now: Date; onEdit: () => void; checking: boolean; onCheck: () => void }) {
  const t = useT();
  const locale = useLocale();
  const deleteSite = useStore((s) => s.deleteSite);
  const restoreSite = useStore((s) => s.restoreSite);
  const saveSite = useStore((s) => s.saveSite);
  const [refresh, setRefresh] = useState(0);
  const { count, hours } = RANGES[range];
  const from = now.getTime() - count * hours * 3600_000;
  const inRange = site.checks.filter((c) => Date.parse(c.at) >= from);
  const data = buckets(site.checks, now, count, hours);
  const lat = latency(inRange);
  const up = uptime(inRange);
  const partial = inRange.length > 0 && Date.parse(inRange[0].at) - from > hours * 3600_000;
  const list = incidents(site.checks).slice(0, 6);
  const state = siteState(site);
  const last = site.checks.at(-1);
  const pct = (v?: number) => (v === undefined ? "—" : formatNumber(locale, v, { style: "percent", maximumFractionDigits: 2 }));
  const remove = () => { deleteSite(site.id); toast(t("st.deleted"), { action: { label: t("common.undo"), onClick: () => restoreSite(site) } }); };
  const togglePin = () => saveSite({ id: site.id, name: site.name, url: site.url, pinned: !site.pinned, ...(site.repo ? { repo: site.repo } : {}) });
  return (
    <Card strong className="relative overflow-hidden" data-testid="site-detail">
      <div aria-hidden className="pointer-events-none absolute -top-24 -right-20 size-72 rounded-full opacity-25 blur-3xl" style={{ background: TONE[state] }} />
      <div className="relative flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="flex items-center gap-2.5 text-xl font-semibold tracking-tight"><Dot state={state} size={12} /><span className="truncate">{site.name}</span></h2>
          <a href={site.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex max-w-full items-center gap-1 truncate text-sm text-fg-muted hover:text-accent-text">{host(site.url)}<ArrowSquareOut className="size-3.5 shrink-0" /></a>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" variant="ghost" onPress={() => { onCheck(); setRefresh((r) => r + 1); }} isDisabled={checking} aria-label={t("st.checkNow")}><ArrowsClockwise className={cn(checking && "animate-spin")} /></Button>
          <Button size="sm" variant="ghost" onPress={togglePin} aria-label={t("st.pin")} aria-pressed={site.pinned}><PushPin weight={site.pinned ? "fill" : "regular"} /></Button>
          <Button size="sm" variant="ghost" onPress={onEdit} aria-label={t("common.edit")}><PencilSimple /></Button>
          <Button size="sm" variant="ghost" onPress={remove} aria-label={t("common.delete")}><Trash /></Button>
        </div>
      </div>
      <div className="relative mt-5 grid grid-cols-3 gap-3">
        <Stat label={t("st.stat.uptimeRange", { range: t(`st.range.${range}`) })} value={pct(up)} sub={partial ? t("st.since", { time: new Date(inRange[0].at).toLocaleString(locale, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) }) : undefined} />
        <Stat label={t("st.stat.p50")} value={lat ? `${lat.p50} ms` : "—"} sub={lat ? t("st.p95", { ms: lat.p95 }) : undefined} />
        <Stat label={t("st.stat.last")} value={!last ? "—" : last.ok ? `HTTP ${last.status}` : last.status ? t("st.httpError", { status: last.status }) : t("st.timeout")} sub={last ? formatRelativeTime(locale, last.at, now) : undefined} />
      </div>
      <div className="relative mt-5">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-muted"><Timer className="size-3.5" />{t("st.latency")}</p>
        <LatencyChart data={data} />
      </div>
      <div className="relative mt-5">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-muted"><WarningCircle className="size-3.5" />{t("st.incidents")}</p>
        {list.length === 0 ? <p className="rounded-xl bg-fill px-3 py-2.5 text-sm text-fg-muted">{t("st.noIncidents")}</p> : (
          <ul className="space-y-1" data-testid="incidents">
            {list.map((x) => (
              <li key={x.start} className="flex items-center gap-3 rounded-xl bg-fill px-3 py-2 text-sm">
                <span className="size-2 shrink-0 rounded-full" style={{ background: x.end ? TONE.slow : TONE.down }} />
                <span className="min-w-0 flex-1 truncate">{x.status ? t("st.httpError", { status: x.status }) : t("st.timeout")} · {t("st.lasted", { count: x.failures })}</span>
                <span className="shrink-0 text-xs text-fg-subtle">{x.end ? formatRelativeTime(locale, x.start, now) : <Badge color={TONE.down}>{t("st.ongoing")}</Badge>}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="relative mt-5">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-fg-muted"><Rocket className="size-3.5" />{t("st.deploys")}{site.repo && <span className="font-mono text-fg-subtle">· {site.repo}</span>}</p>
        <Deploys key={site.repo ?? ""} repo={site.repo} refresh={refresh} />
      </div>
    </Card>
  );
}

export function StatusView() {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const sites = useStore((s) => s.sites);
  const recordCheck = useStore((s) => s.recordCheck);
  const [range, setRange] = useState<Range>("24h");
  const [selectedId, setSelectedId] = useState<string>();
  const [editing, setEditing] = useState<Site | "new">();
  const [checking, setChecking] = useState<ReadonlySet<string>>(() => new Set());
  const [now, setNow] = useState(() => new Date());
  const sitesRef = useRef(sites);
  const busy = useRef(new Set<string>());
  useEffect(() => { sitesRef.current = sites; }, [sites]);

  const sorted = useMemo(() => [...sites].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.name.localeCompare(b.name, locale)), [sites, locale]);
  const selected = sorted.find((s) => s.id === selectedId) ?? sorted[0];

  const check = useCallback(async (ids: string[]) => {
    if (!navigator.onLine) return;
    const todo = ids.filter((id) => !busy.current.has(id));
    if (!todo.length) return;
    todo.forEach((id) => busy.current.add(id));
    setChecking(new Set(busy.current));
    await Promise.all(todo.map(async (id) => {
      const site = sitesRef.current.find((s) => s.id === id);
      if (!site) return;
      const before = siteState(site);
      const result = await probe(site.url);
      if (!result || sitesRef.current.find((s) => s.id === id)?.url !== site.url) return;
      recordCheck(id, result);
      if (!result.ok && before !== "down") toast.error(t("st.down.toast", { name: site.name }));
    }));
    todo.forEach((id) => busy.current.delete(id));
    setChecking(new Set(busy.current));
    setNow(new Date());
  }, [recordCheck, t]);

  useEffect(() => {
    if (!online) return;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      const at = new Date();
      setNow(at);
      const due = sitesRef.current.filter((s) => isDue(s, at)).map((s) => s.id);
      if (due.length) void check(due);
    };
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { window.clearTimeout(first); window.clearInterval(id); document.removeEventListener("visibilitychange", tick); };
  }, [online, check]);

  useEffect(() => {
    const fresh = sites.filter((s) => !s.checks.length).map((s) => s.id);
    if (!online || !fresh.length) return;
    const id = window.setTimeout(() => void check(fresh), 0);
    return () => window.clearTimeout(id);
  }, [sites, online, check]);

  const state = overall(sites);
  const down = sites.filter((s) => siteState(s) === "down").length;
  const all = sites.flatMap((s) => s.checks);
  const dayAgo = now.getTime() - DAY;
  const day = uptime(all, new Date(dayAgo));
  const lat = latency(all.filter((c) => Date.parse(c.at) >= dayAgo));
  const dayIncidents = sites.reduce((n, s) => n + incidents(s.checks).filter((x) => !x.end || Date.parse(x.end) >= dayAgo).length, 0);
  const lastAt = all.reduce<string | undefined>((m, c) => (!m || c.at > m ? c.at : m), undefined);
  const { count, hours } = RANGES[range];
  const pct = (v?: number) => (v === undefined ? "—" : formatNumber(locale, v, { style: "percent", maximumFractionDigits: 2 }));
  const bucketLabel = (b: Bucket) => (b.uptime === undefined ? t("st.noData") : t("st.bucket", { time: new Date(b.start).toLocaleString(locale, { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" }), uptime: pct(b.uptime), checks: b.checks }));

  return (
    <Page
      wide
      title={t("nav.status")}
      subtitle={t("st.subtitle")}
      actions={
        <div className="flex items-center gap-2">
          {sites.length > 0 && <Button variant="glass" onPress={() => void check(sites.map((s) => s.id))} isDisabled={!online || checking.size > 0}><ArrowsClockwise className={cn(checking.size > 0 && "animate-spin")} />{checking.size ? t("st.checking") : t("st.checkAll")}</Button>}
          <Button variant="primary" onPress={() => setEditing("new")}><Plus weight="bold" />{t("st.add")}</Button>
        </div>
      }
    >
      {sites.length === 0 ? (
        <Card className="py-10"><EmptyState icon={<Pulse />} title={t("st.empty")} hint={t("st.emptyHint")} action={<Button variant="primary" onPress={() => setEditing("new")}><Plus weight="bold" />{t("st.add")}</Button>} /></Card>
      ) : (
        <Stagger className="space-y-5">
          <Card strong className="relative overflow-hidden" data-testid="status-hero">
            <div aria-hidden className="pointer-events-none absolute inset-0 opacity-60" style={{ background: `radial-gradient(120% 140% at 0% 0%, color-mix(in oklab, ${TONE[state]} 22%, transparent), transparent 60%)` }} />
            <div className="relative flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <motion.div key={state} initial={{ scale: 0.7, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 260, damping: 16 }} className="grid size-14 shrink-0 place-items-center rounded-2xl" style={{ background: `color-mix(in oklab, ${TONE[state]} 16%, transparent)` }}><Dot state={state} size={16} /></motion.div>
                <div className="min-w-0">
                  <p className="text-xl font-semibold tracking-tight" data-testid="overall">{state === "down" ? t("st.state.down", { count: down }) : t(`st.state.${state}`)}</p>
                  <p className="mt-0.5 text-sm text-fg-muted">{online ? (lastAt ? `${t("st.lastCheck", { time: formatRelativeTime(locale, lastAt, now) })} · ${t("st.autoCheck")}` : t("st.autoCheck")) : <span className="inline-flex items-center gap-1.5"><WifiSlash className="size-4" />{t("st.offline")}</span>}</p>
                </div>
              </div>
              <Segmented value={range} onChange={setRange} label={t("st.range")} options={(Object.keys(RANGES) as Range[]).map((r) => ({ value: r, label: t(`st.range.${r}`) }))} />
            </div>
            <div className="relative mt-5 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Stat label={t("st.stat.sites")} value={<AnimatedNumber value={sites.length} />} sub={t("st.stat.upCount", { up: sites.length - down, total: sites.length })} />
              <Stat label={t("st.stat.uptime")} value={pct(day)} />
              <Stat label={t("st.stat.p50")} value={lat ? <><AnimatedNumber value={lat.p50} /> ms</> : "—"} sub={lat ? t("st.p95", { ms: lat.p95 }) : undefined} />
              <Stat label={t("st.stat.incidents")} value={<AnimatedNumber value={dayIncidents} />} />
            </div>
          </Card>

          <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <Card>
              <CardHeader title={t("st.stat.sites")} icon={<Globe />} />
              <ul className="-mx-2 space-y-1" data-testid="site-list">
                <AnimatePresence initial={false}>
                  {sorted.map((s) => {
                    const st = siteState(s);
                    const u = uptime(s.checks, new Date(now.getTime() - count * hours * 3600_000));
                    const active = selected?.id === s.id;
                    return (
                      <motion.li key={s.id} layout initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }}>
                        <button type="button" onClick={() => setSelectedId(s.id)} aria-pressed={active} className={cn("w-full rounded-2xl px-3 py-3 text-left transition-colors", active ? "bg-accent/10 ring-1 ring-accent/30" : "hover:bg-fill")}>
                          <div className="flex items-center gap-3">
                            <Dot state={checking.has(s.id) ? "unknown" : st} />
                            <div className="min-w-0 flex-1">
                              <p className="flex items-center gap-1.5 text-sm font-semibold">{s.pinned && <PushPin weight="fill" className="size-3 shrink-0 text-accent-text" />}<span className="truncate">{s.name}</span></p>
                              <p className="truncate text-xs text-fg-subtle">{host(s.url)}</p>
                            </div>
                            <div className="shrink-0 text-right">
                              <Badge color={TONE[st]}>{t(`st.badge.${st}`)}</Badge>
                              <p className="tabular mt-1 text-xs text-fg-muted">{u === undefined ? t("st.noData") : t("st.uptime", { value: pct(u) })}</p>
                            </div>
                          </div>
                          <Strip data={buckets(s.checks, now, count, hours)} label={bucketLabel} className="mt-2.5" />
                        </button>
                      </motion.li>
                    );
                  })}
                </AnimatePresence>
              </ul>
            </Card>
            {selected && <Detail key={selected.id} site={selected} range={range} now={now} onEdit={() => setEditing(selected)} checking={checking.has(selected.id)} onCheck={() => void check([selected.id])} />}
          </div>
        </Stagger>
      )}
      {editing && <SiteDialog key={editing === "new" ? "new" : editing.id} site={editing === "new" ? undefined : editing} onClose={() => setEditing(undefined)} />}
    </Page>
  );
}
