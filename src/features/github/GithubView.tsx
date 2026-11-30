"use client";

import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { ArrowSquareOut, ArrowsClockwise, Flame, GitFork, GitMerge, GitPullRequest, GithubLogo, Key, MagnifyingGlass, Star, WarningCircle, WifiSlash } from "@/components/icons";
import { Page } from "@/components/shell/Page";
import { AnimatedNumber, Badge, Button, Card, CardHeader, EmptyState, Field, Input, Segmented, Stagger } from "@/components/ui/primitives";
import { formatNumber, formatRelativeTime, formatShortDay, formatWeekday } from "@/lib/format";
import { ageDays, calendarWeeks, contributionStats, languageColor, languageShare, type ContributionDay, type GithubItem, type GithubSnapshot } from "@/lib/github";
import { cachedSnapshot, clearSnapshot, fetchSnapshot, GITHUB_FRESH_MS, saveSnapshot, GithubError, githubToken, setGithubToken } from "@/lib/github-client";
import { useOnline, useToday } from "@/lib/hooks";
import { useLocale, useT } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { DayKey } from "@/lib/types";
import { cn } from "@/lib/utils";

const LEVEL_FILL = ["var(--fill)", "color-mix(in oklab, var(--accent) 32%, var(--fill))", "color-mix(in oklab, var(--accent) 56%, var(--fill))", "color-mix(in oklab, var(--accent) 78%, var(--fill))", "var(--accent)"];

function Connect({ onConnect, busy }: { onConnect: (login: string, token: string) => void; busy: boolean }) {
  const t = useT();
  const [login, setLogin] = useState("");
  const [token, setToken] = useState(githubToken);
  const [showToken, setShowToken] = useState(!!token);
  const submit = (e: FormEvent) => { e.preventDefault(); if (login.trim()) onConnect(login.trim().replace(/^@/, ""), token); };
  return (
    <Card strong className="relative mx-auto max-w-xl overflow-hidden" data-testid="gh-connect">
      <div aria-hidden className="pointer-events-none absolute -right-16 -top-20 size-64 rounded-full bg-accent/20 blur-3xl" />
      <motion.div initial={{ rotate: -12, scale: 0.8, opacity: 0 }} animate={{ rotate: 0, scale: 1, opacity: 1 }} transition={{ type: "spring", stiffness: 200, damping: 16 }} className="mb-4 grid size-14 place-items-center rounded-2xl bg-fg text-bg [&_svg]:size-8"><GithubLogo weight="fill" /></motion.div>
      <h2 className="text-xl font-semibold tracking-tight">{t("gh.connectTitle")}</h2>
      <p className="mt-1 text-sm text-fg-muted">{t("gh.connectHint")}</p>
      <form onSubmit={submit} className="mt-5 space-y-3">
        <Field label={t("gh.login")}><Input value={login} onChange={(e) => setLogin(e.target.value)} placeholder="octocat" autoComplete="username" autoFocus maxLength={40} /></Field>
        {showToken ? (
          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }}>
            <Field label={t("gh.token")}><Input type="password" value={token} onChange={(e) => setToken(e.target.value)} placeholder="github_pat_…" autoComplete="off" /></Field>
            <p className="mt-1.5 text-xs text-fg-subtle">{t("gh.tokenHint")}</p>
          </motion.div>
        ) : (
          <button type="button" onClick={() => setShowToken(true)} className="inline-flex items-center gap-1.5 text-xs font-medium text-accent-text hover:underline"><Key className="size-3.5" />{t("gh.token")}</button>
        )}
        <Button type="submit" variant="primary" className="w-full" disabled={!login.trim() || busy}>{busy ? <ArrowsClockwise className="animate-spin" /> : <GithubLogo />}{t("gh.connect")}</Button>
      </form>
    </Card>
  );
}

function Profile({ snap, busy, onRefresh, onChange }: { snap: GithubSnapshot; busy: boolean; onRefresh: () => void; onChange: () => void }) {
  const t = useT();
  const locale = useLocale();
  const online = useOnline();
  const u = snap.user;
  return (
    <Card strong className="relative overflow-hidden" data-testid="gh-profile">
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-br from-accent/12 via-transparent to-transparent" />
      <div className="relative flex flex-wrap items-center gap-4">
        <motion.img initial={{ scale: 0.85, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} src={u.avatar} alt="" className="size-16 rounded-2xl object-cover ring-2 ring-hairline-strong" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-xl font-semibold tracking-tight">{u.name ?? u.login}</h2>
          <a href={u.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-fg-muted hover:text-accent-text">@{u.login}<ArrowSquareOut className="size-3.5" /></a>
          {u.bio && <p className="mt-1 line-clamp-2 text-sm text-fg-muted">{u.bio}</p>}
          <div className="mt-2 flex flex-wrap gap-1.5"><Badge>{t("gh.followers", { count: u.followers })}</Badge><Badge>{t("gh.repos", { count: u.repos })}</Badge></div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <span className="flex items-center gap-1 text-xs text-fg-subtle">{!online && <WifiSlash className="size-3.5" />}{t(online ? "gh.synced" : "gh.offline", { time: formatRelativeTime(locale, snap.fetchedAt) })}</span>
          <div className="flex gap-2">
            <Button size="sm" onClick={onRefresh} disabled={busy || !online}><ArrowsClockwise className={cn(busy && "animate-spin")} />{t("gh.refresh")}</Button>
            <Button size="sm" variant="ghost" onClick={onChange}>{t("gh.change")}</Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

function Metrics({ snap, today }: { snap: GithubSnapshot; today: DayKey }) {
  const t = useT();
  const stats = snap.calendar && contributionStats(snap.calendar, today);
  const items = [
    { label: t("gh.contributions"), value: stats?.total ?? 0, sub: stats?.best ? t("gh.best", { count: stats.best.count, date: formatShortDay(useStore.getState().settings.locale, stats.best.date) }) : undefined, icon: <GithubLogo /> },
    { label: t("gh.streak"), value: stats?.current ?? 0, suffix: " d", sub: stats ? t("gh.streakHint", { count: stats.longest }) : undefined, icon: <Flame weight="fill" />, hot: (stats?.current ?? 0) >= 3 },
    { label: t("gh.openPrs"), value: snap.totals?.openPrs ?? snap.openPrs.length, sub: t("gh.openPrsHint", { count: snap.openPrs.filter((p) => p.draft).length }), icon: <GitPullRequest /> },
    { label: t("gh.merged"), value: snap.totals?.mergedPrs ?? snap.mergedPrs.length, sub: t("gh.mergedHint", { count: snap.totals?.issues ?? snap.issues.length }), icon: <GitMerge /> },
  ];
  return (
    <Stagger className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" data-testid="gh-metrics">
      {items.map((m) => (
        <Card key={m.label} interactive className="relative overflow-hidden p-4">
          {m.hot && <motion.div aria-hidden className="pointer-events-none absolute -right-6 -top-6 size-24 rounded-full bg-warning/25 blur-2xl" animate={{ scale: [1, 1.15, 1] }} transition={{ repeat: Infinity, duration: 2.4 }} />}
          <p className="flex items-center gap-1.5 text-xs font-medium text-fg-muted"><span className={cn("[&_svg]:size-3.5", m.hot ? "text-warning" : "text-accent-text")}>{m.icon}</span><span className="truncate">{m.label}</span></p>
          <p className="tabular mt-1.5 text-3xl font-semibold tracking-tight"><AnimatedNumber value={m.value} />{m.suffix}</p>
          {m.sub && <p className="mt-0.5 truncate text-xs text-fg-subtle">{m.sub}</p>}
        </Card>
      ))}
    </Stagger>
  );
}

function Heatmap({ days, today }: { days: ContributionDay[]; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const weeks = useMemo(() => calendarWeeks(days), [days]);
  const stats = useMemo(() => contributionStats(days, today), [days, today]);
  const [picked, setPicked] = useState<ContributionDay>();
  const shown = picked ?? days.at(-1);
  const months = weeks.map((w, i) => { const first = w.find(Boolean)!; const m = first.date.slice(5, 7); const prev = weeks[i - 1]?.find(Boolean)?.date.slice(5, 7); return m !== prev && first.date.slice(8) <= "07" ? first.date : undefined; });
  const maxWeekday = Math.max(1, ...stats.weekdays);
  const change = stats.prev7 ? Math.round(((stats.last7 - stats.prev7) / stats.prev7) * 100) : 0;
  return (
    <div>
      <div className="overflow-x-auto pb-2">
        <div className="inline-flex min-w-full flex-col gap-1">
          <div className="flex gap-[3px] pl-0 text-[10px] text-fg-subtle">
            {months.map((m, i) => <span key={i} className="w-[11px] shrink-0 overflow-visible whitespace-nowrap">{m ? new Intl.DateTimeFormat(locale, { month: "short" }).format(new Date(`${m}T12:00:00Z`)) : ""}</span>)}
          </div>
          <div className="flex gap-[3px]" role="grid" aria-label={t("gh.calendar")}>
            {weeks.map((w, i) => (
              <motion.div key={i} className="flex flex-col gap-[3px]" initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.008 }}>
                {Array.from({ length: 7 }, (_, j) => {
                  const d = w[j];
                  if (!d) return <span key={j} className="size-[11px]" />;
                  const label = d.count ? t("gh.dayCount", { count: d.count, date: formatShortDay(locale, d.date) }) : t("gh.dayNone", { date: formatShortDay(locale, d.date) });
                  return <button key={j} type="button" title={label} aria-label={label} onMouseEnter={() => setPicked(d)} onFocus={() => setPicked(d)} onClick={() => setPicked(d)} className={cn("size-[11px] rounded-[3px] transition-transform hover:scale-150 focus-visible:scale-150 focus-visible:outline-none", shown?.date === d.date && "ring-1 ring-fg")} style={{ background: LEVEL_FILL[d.level] }} />;
                })}
              </motion.div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3 text-xs text-fg-muted">
        <AnimatePresence mode="wait"><motion.span key={shown?.date} initial={{ opacity: 0, y: 3 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -3 }} className="tabular font-medium text-fg" data-testid="gh-day">{shown && (shown.count ? t("gh.dayCount", { count: shown.count, date: formatShortDay(locale, shown.date) }) : t("gh.dayNone", { date: formatShortDay(locale, shown.date) }))}</motion.span></AnimatePresence>
        <span className="flex items-center gap-1">{t("gh.less")}{LEVEL_FILL.map((c, i) => <span key={i} className="size-[11px] rounded-[3px]" style={{ background: c }} />)}{t("gh.more")}</span>
      </div>
      <div className="mt-5 grid gap-6 sm:grid-cols-[1fr_auto] sm:items-end">
        <div>
          <p className="mb-2 text-xs font-medium text-fg-muted">{t("gh.weekdays")}</p>
          <div className="flex h-20 items-end gap-2">
            {[1, 2, 3, 4, 5, 6, 0].map((wd, i) => (
              <div key={wd} className="flex flex-1 flex-col items-center gap-1">
                <motion.div className="w-full rounded-md bg-gradient-to-t from-accent/50 to-accent" initial={{ height: 0 }} animate={{ height: `${Math.max(4, (stats.weekdays[wd] / maxWeekday) * 64)}px` }} transition={{ type: "spring", stiffness: 120, damping: 18, delay: i * 0.04 }} title={String(stats.weekdays[wd])} />
                <span className="text-[10px] text-fg-subtle">{formatWeekday(locale, `2026-11-${String(15 + wd).padStart(2, "0")}`, "narrow")}</span>
              </div>
            ))}
          </div>
        </div>
        <div className="rounded-2xl bg-fill p-3 text-right">
          <p className="tabular text-lg font-semibold">{t("gh.week", { count: stats.last7 })}</p>
          {stats.prev7 > 0 && <p className={cn("text-xs", change >= 0 ? "text-success" : "text-danger")}>{t(change >= 0 ? "gh.weekUp" : "gh.weekDown", { pct: Math.abs(change) })}</p>}
        </div>
      </div>
    </div>
  );
}

type Tab = "open" | "merged" | "reviews" | "issues";
const TOTAL_KEY = { open: "openPrs", merged: "mergedPrs", reviews: "reviews", issues: "issues" } as const;

function Items({ snap, today }: { snap: GithubSnapshot; today: DayKey }) {
  const t = useT();
  const locale = useLocale();
  const [tab, setTab] = useState<Tab>("open");
  const lists: Record<Tab, GithubItem[] | undefined> = { open: snap.openPrs, merged: snap.mergedPrs, reviews: snap.reviews, issues: snap.issues };
  const tabs = (["open", "merged", "reviews", "issues"] as Tab[]).filter((k) => lists[k]);
  const items = lists[tab] ?? [];
  return (
    <Card data-testid="gh-items">
      <CardHeader title={t("gh.prs")} icon={<GitPullRequest />} action={<Segmented value={tab} onChange={setTab} label={t("gh.prs")} options={tabs.map((k) => ({ value: k, label: `${t(`gh.tab.${k}`)} ${snap.totals?.[TOTAL_KEY[k]] ?? lists[k]!.length}` }))} />} />
      {items.length === 0 ? <EmptyState icon={<GitPullRequest />} title={t("gh.emptyList")} /> : (
        <ul className="-mx-2 space-y-1">
          <AnimatePresence initial={false} mode="popLayout">
            {items.map((it, i) => {
              const age = ageDays(it, today);
              return (
                <motion.li key={`${tab}-${it.url}`} layout initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0, transition: { delay: i * 0.02 } }} exit={{ opacity: 0 }}>
                  <a href={it.url} target="_blank" rel="noopener noreferrer" className="group flex items-start gap-3 rounded-xl p-2 transition-colors hover:bg-fill">
                    <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4", tab === "merged" ? "bg-[color-mix(in_oklab,#8250df_18%,transparent)] text-[#8250df]" : it.draft ? "bg-fill text-fg-subtle" : tab === "issues" ? "bg-success/15 text-success" : "bg-success/15 text-success")}>{tab === "merged" ? <GitMerge /> : tab === "issues" ? <WarningCircle /> : <GitPullRequest />}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium group-hover:text-accent-text">{it.title}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-fg-subtle"><span className="truncate">{it.repo} #{it.number}</span>{it.draft && <Badge>{t("gh.draft")}</Badge>}{it.comments > 0 && <span>{t("gh.comments", { count: it.comments })}</span>}</span>
                    </span>
                    <span className={cn("tabular shrink-0 text-xs", tab !== "merged" && age > 7 ? "text-warning" : "text-fg-subtle")}>{tab === "merged" && it.closedAt ? formatRelativeTime(locale, it.closedAt) : t("gh.age", { count: age })}</span>
                  </a>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </Card>
  );
}

function Repos({ snap }: { snap: GithubSnapshot }) {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [language, setLanguage] = useState<string>();
  const share = useMemo(() => languageShare(snap.repos), [snap.repos]);
  const q = query.trim().toLocaleLowerCase();
  const repos = snap.repos.filter((r) => (!language || r.language === language) && (!q || `${r.name} ${r.description ?? ""}`.toLocaleLowerCase().includes(q))).slice(0, 24);
  return (
    <Card data-testid="gh-repos">
      <CardHeader title={t("gh.repositories")} icon={<GitFork />} />
      {share.length > 0 && (
        <div className="mb-4">
          <div className="flex h-2.5 overflow-hidden rounded-full bg-fill" aria-label={t("gh.languages")}>
            {share.map((s, i) => <motion.button key={s.language} type="button" tabIndex={-1} aria-hidden title={`${s.language} ${Math.round(s.share * 100)} %`} onClick={() => setLanguage((l) => (l === s.language ? undefined : s.language))} className={cn("h-full", language && language !== s.language && "opacity-30")} style={{ background: languageColor(s.language) }} initial={{ width: 0 }} animate={{ width: `${s.share * 100}%` }} transition={{ delay: 0.1 + i * 0.05, type: "spring", stiffness: 80, damping: 18 }} />)}
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {share.slice(0, 8).map((s) => <button key={s.language} type="button" onClick={() => setLanguage((l) => (l === s.language ? undefined : s.language))} aria-pressed={language === s.language} className={cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11.5px] transition-colors", language === s.language ? "bg-fg text-bg" : "bg-fill text-fg-muted hover:bg-fill-strong")}><span className="size-2 rounded-full" style={{ background: languageColor(s.language) }} />{s.language} {Math.round(s.share * 100)} %</button>)}
          </div>
        </div>
      )}
      <div className="relative mb-3">
        <MagnifyingGlass className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-fg-subtle" />
        <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("gh.searchRepos")} aria-label={t("gh.searchRepos")} className="pl-9" />
      </div>
      {repos.length === 0 ? <EmptyState icon={<GitFork />} title={t("gh.noRepos")} /> : (
        <ul className="grid gap-2 sm:grid-cols-2">
          {repos.map((r) => (
            <motion.li key={r.name} layout whileHover={{ y: -2 }}>
              <a href={r.url} target="_blank" rel="noopener noreferrer" className="block h-full rounded-2xl border border-hairline p-3 transition-colors hover:border-hairline-strong hover:bg-fill">
                <span className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.name.split("/").pop()}</span>{r.private && <Badge>{t("gh.private")}</Badge>}{r.archived && <Badge>{t("gh.archived")}</Badge>}{r.fork && <Badge>{t("gh.fork")}</Badge>}</span>
                {r.description && <span className="mt-1 line-clamp-2 block text-xs text-fg-muted">{r.description}</span>}
                <span className="mt-2 flex flex-wrap items-center gap-3 text-[11.5px] text-fg-subtle">
                  {r.language && <span className="inline-flex items-center gap-1"><span className="size-2 rounded-full" style={{ background: languageColor(r.language) }} />{r.language}</span>}
                  {r.stars > 0 && <span className="inline-flex items-center gap-1"><Star className="size-3" />{formatNumber(locale, r.stars)}</span>}
                  {r.forks > 0 && <span className="inline-flex items-center gap-1"><GitFork className="size-3" />{r.forks}</span>}
                  {r.pushedAt && <span>{t("gh.pushed", { time: formatRelativeTime(locale, r.pushedAt) })}</span>}
                </span>
              </a>
            </motion.li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export function GithubView() {
  const t = useT();
  const today = useToday();
  const login = useStore((s) => s.settings.githubLogin);
  const hydrated = useStore((s) => s.hydrated);
  const [snap, setSnap] = useState<GithubSnapshot>();
  const [busy, setBusy] = useState(false);
  const generation = useRef(0);

  const load = useCallback(async (name: string, token?: string) => {
    const run = ++generation.current;
    setBusy(true);
    try {
      const next = await fetchSnapshot(name, token);
      if (run !== generation.current) return;
      saveSnapshot(next);
      setSnap(next);
      if (next.login !== useStore.getState().settings.githubLogin) useStore.getState().setSettings({ githubLogin: next.login });
    } catch (e) {
      const code = e instanceof GithubError ? e.code : "network";
      if (run === generation.current) toast.error(t(`gh.err.${code}`));
    } finally {
      if (run === generation.current) setBusy(false);
    }
  }, [t]);

  useEffect(() => {
    if (!hydrated || !login) return;
    const cached = cachedSnapshot(login);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the offline copy lives outside React
    setSnap(cached);
    if ((!cached || Date.now() - Date.parse(cached.fetchedAt) > GITHUB_FRESH_MS) && navigator.onLine) void load(login);
  }, [hydrated, login, load]);

  const connect = (name: string, token: string) => { setGithubToken(token); void load(name, token.trim()); };
  const change = () => { generation.current++; setBusy(false); clearSnapshot(); setSnap(undefined); useStore.getState().setSettings({ githubLogin: undefined }); };
  const shown = snap && login && snap.login.toLowerCase() === login.toLowerCase() ? snap : undefined;

  return (
    <Page title={t("nav.github")} subtitle={t("gh.subtitle")}>
      {!login || (!shown && !busy) ? (
        <Connect onConnect={connect} busy={busy} />
      ) : !shown ? (
        <div className="grid gap-4" aria-busy>{[0, 1, 2].map((i) => <div key={i} className="h-32 animate-pulse rounded-(--radius-card) bg-fill" />)}</div>
      ) : (
        <>
          <Profile snap={shown} busy={busy} onRefresh={() => void load(shown.login)} onChange={change} />
          <Metrics snap={shown} today={today} />
          <Card className="mt-4" data-testid="gh-calendar">
            <CardHeader title={t("gh.calendar")} icon={<Flame />} />
            {shown.calendar?.length ? <Heatmap days={shown.calendar} today={today} /> : <EmptyState icon={<WarningCircle />} title={t("gh.calendarMissing")} />}
          </Card>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <Items snap={shown} today={today} />
            <Repos snap={shown} />
          </div>
        </>
      )}
    </Page>
  );
}
