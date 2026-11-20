import { addDays, completionRate, currentStreak, dayKey, dueLabelKind, isScheduled, reviewWindow } from "./dates";
import { focusTasks, matches, suggestNext } from "./domain";
import { computePortfolio } from "@/features/finance/portfolio";
import type { FinanceBackup } from "./backup";
import { sessionsOn, type FocusHistory } from "./focus";
import type { AppData, ChatAction, DayKey, Locale, Priority, Task } from "./types";

/**
 * On-device assistant. It reads the workspace and answers a fixed set of intents without any network call,
 * so the Assistant works offline and without an API key. When a model is configured, /api/assistant
 * answers instead and this is the fallback.
 *
 * Either way the assistant only *proposes* changes: actions are applied after the user approves them.
 */

type Workspace = Pick<AppData, "tasks" | "habits" | "goals" | "notes"> & Partial<Pick<AppData, "projects">> & {
  finance?: FinanceBackup;
  focus?: FocusHistory;
  quotes?: Record<string, { price: number; currency?: string }>;
};

export interface AssistantReply {
  content: string;
  actions?: ChatAction[];
}

export type Intent = "finance" | "summary" | "week" | "triage" | "breakdown" | "add_task" | "add_note" | "help";

const pick = (locale: Locale, cs: string, en: string) => (locale === "cs" ? cs : en);

function csPlural(n: number, one: string, few: string, many: string) {
  return n === 1 ? one : n >= 2 && n <= 4 ? few : many;
}

function count(locale: Locale, n: number, cs: [string, string, string], en: [string, string]) {
  return `${n} ${locale === "cs" ? csPlural(n, ...cs) : n === 1 ? en[0] : en[1]}`;
}

/**
 * Open tasks that need sorting. Inbox tasks (no project) need it when they have no date or are overdue, oldest
 * first and undated last; tasks already in a project only when they are overdue.
 */
export function triageTasks(open: Task[], today: DayKey): { inbox: Task[]; overdueInProjects: Task[] } {
  const overdue = (t: Task) => dueLabelKind(t.due, today) === "overdue";
  const byDue = (a: Task, b: Task) => (a.due ?? "9999").localeCompare(b.due ?? "9999");
  return {
    inbox: open.filter((t) => !t.projectId && (!t.due || overdue(t))).sort(byDue),
    overdueInProjects: open.filter((t) => t.projectId && overdue(t)).sort(byDue),
  };
}

export function dailyBrief(data: Workspace, today: DayKey, locale: Locale): { headline: string; points: string[] } {
  const open = data.tasks.filter((t) => t.status !== "done");
  const overdue = open.filter((t) => dueLabelKind(t.due, today) === "overdue");
  const dueToday = open.filter((t) => t.due === today);
  const focus = focusTasks(data.tasks, today);
  const focusOpen = focus.filter((t) => t.status !== "done");
  const habits = data.habits.filter((h) => !h.archived && isScheduled(h, today));
  const habitsLeft = habits.filter((h) => !h.log.includes(today));
  const next = suggestNext(data.tasks, today, 1)[0];

  let headline: string;
  if (open.length === 0 && habitsLeft.length === 0) {
    headline = pick(locale, "Všechno hotovo. Dnešek je čistý.", "Everything is done. Today is clear.");
  } else if (focus.length === 0) {
    headline = pick(
      locale,
      `Dnes máš ${count(locale, dueToday.length, ["úkol", "úkoly", "úkolů"], ["task", "tasks"])} s termínem. Vyber si tři priority a začni tou nejdůležitější.`,
      `You have ${count(locale, dueToday.length, ["", "", ""], ["task", "tasks"])} due today. Pick your three priorities and start with the one that matters most.`,
    );
  } else if (focusOpen.length === 0) {
    headline = pick(locale, "Dnešní priority jsou hotové. Zbytek je bonus.", "Today's priorities are done. The rest is a bonus.");
  } else {
    headline = pick(
      locale,
      `Zbývá ${count(locale, focusOpen.length, ["priorita", "priority", "priorit"], ["priority", "priorities"])}. Další na řadě: „${focusOpen[0].title}“.`,
      `${count(locale, focusOpen.length, ["", "", ""], ["priority", "priorities"])} left. Up next: “${focusOpen[0].title}”.`,
    );
  }

  const points: string[] = [];
  const triggered = data.finance?.alerts.filter((a) => a.triggeredAt !== null) ?? [];
  if (triggered.length) points.push(pick(locale, `Spuštěné cenové alerty (${triggered.length}): `, `Triggered price alerts (${triggered.length}): `) + triggered.map((a) => `${a.symbol} ${a.direction === "above" ? "≥" : "≤"} ${a.target} (${a.triggeredPrice ?? "—"})`).join(", "));
  if (overdue.length > 0) {
    points.push(
      pick(
        locale,
        `${count(locale, overdue.length, ["úkol je", "úkoly jsou", "úkolů je"], ["task is", "tasks are"])} po termínu, nejstarší: „${[...overdue].sort((a, b) => a.due!.localeCompare(b.due!))[0].title}“.`,
        `${count(locale, overdue.length, ["", "", ""], ["task is", "tasks are"])} overdue, oldest: “${[...overdue].sort((a, b) => a.due!.localeCompare(b.due!))[0].title}”.`,
      ),
    );
  }
  if (dueToday.length > 0) {
    points.push(pick(locale,
      `Dnes má termín ${count(locale, dueToday.length, ["úkol", "úkoly", "úkolů"], ["task", "tasks"])}.`,
      `${count(locale, dueToday.length, ["", "", ""], ["task due", "tasks due"])} today.`,
    ));
  }
  if (next && !focus.some((f) => f.id === next.id) && dueLabelKind(next.due, today) !== "overdue") {
    points.push(pick(locale, `Dobrý další krok: „${next.title}“.`, `A good next step: “${next.title}”.`));
  }
  if (habits.length > 0) {
    points.push(
      habitsLeft.length === 0
        ? pick(locale, "Všechny dnešní návyky jsou splněné.", "All of today's habits are done.")
        : pick(
            locale,
            `Zbývá ${count(locale, habitsLeft.length, ["návyk", "návyky", "návyků"], ["habit", "habits"])}: ${habitsLeft.map((h) => h.name).join(", ")}.`,
            `${count(locale, habitsLeft.length, ["", "", ""], ["habit", "habits"])} left: ${habitsLeft.map((h) => h.name).join(", ")}.`,
          ),
    );
  }
  const atRisk = habitsLeft.map((h) => ({ h, s: currentStreak(h, today) })).sort((a, b) => b.s - a.s)[0];
  if (atRisk && atRisk.s >= 3) {
    points.push(pick(locale, `Série ${atRisk.s} dní u „${atRisk.h.name}“ dnes čeká na pokračování.`, `Your ${atRisk.s}-day streak on “${atRisk.h.name}” is waiting for today.`));
  }
  const inbox = triageTasks(open, today).inbox;
  if (inbox.length > 0) {
    points.push(
      pick(
        locale,
        `V doručené poště ${csPlural(inbox.length, "čeká", "čekají", "čeká")} na roztřídění ${count(locale, inbox.length, ["úkol", "úkoly", "úkolů"], ["task", "tasks"])} bez termínu nebo po termínu.`,
        `${count(locale, inbox.length, ["", "", ""], ["inbox task", "inbox tasks"])} ${inbox.length === 1 ? "needs" : "need"} triage: undated or overdue.`,
      ),
    );
  }
  if (points.length === 0) points.push(pick(locale, "Nic nehoří. Přidej si, co chceš dnes stihnout.", "Nothing is urgent. Add what you want to get done today."));
  return { headline, points };
}

export function detectIntent(prompt: string): { intent: Intent; arg: string } {
  const p = prompt.trim();
  const rules: [Intent, RegExp][] = [
    ["finance", /^(?:portfolio(?:\s+summary)?|finance|shrnutí\s+portfolia|shrnuti\s+portfolia)$/i],
    ["add_task", /^(?:přidej|pridej|přidat|pridat|vytvoř|vytvor|nový|novy|add|create|new)\s+(?:mi\s+)?(?:úkol|ukol|task|todo)\s*:?\s*(.*)$/i],
    ["add_note", /^(?:(?:přidej|pridej|zapiš|zapis|ulož|uloz|add|save|create|new)\s+)?(?:poznámk[au]|poznamk[au]|note)\s*:?\s*(.*)$/i],
    ["breakdown", /(?:rozlož|rozloz|rozděl|rozdel|rozpad|break\s*down|split|plan(?:\s+out)?|naplánuj|naplanuj)\s*(?:mi\s+)?(?:projekt|project|úkol|ukol|task)?\s*:?\s*(.*)$/i],
    ["triage", /(?:roztřiď|roztrid|třídění|trideni|triage|inbox|uklid|ukliď|tidy|sort)/i],
    ["week", /(?:týden|tyden|týdenní|tydenni|week|review)/i],
    ["summary", /(?:shrn|souhrn|přehled|prehled|dnes|dnešek|dnesek|summar|today|my day|brief|co mám|co mam)/i],
  ];
  for (const [intent, re] of rules) {
    const m = p.match(re);
    if (m) return { intent, arg: (m[1] ?? "").trim() };
  }
  return { intent: "help", arg: "" };
}

/** Pulls a due date and priority out of free text: "zaplatit nájem zítra !!" → { title, due, priority }. */
export function parseTaskText(text: string, today: DayKey): { title: string; due?: DayKey; priority: Priority } {
  let title = text;
  let due: DayKey | undefined;
  let priority: Priority = 0;
  const bang = title.match(/\s*(!{1,3})\s*$/);
  if (bang) {
    priority = bang[1].length as Priority;
    title = title.slice(0, bang.index).trim();
  }
  const dates: [RegExp, number][] = [
    [/\b(?:dnes|today)\b/i, 0],
    [/(?:^|\s)(?:zítra|zitra|tomorrow)\b/i, 1],
    [/(?:^|\s)(?:pozítří|pozitri)\b/i, 2],
    [/(?:^|\s)(?:příští týden|pristi tyden|next week)\b/i, 7],
  ];
  for (const [re, offset] of dates) {
    if (re.test(title)) {
      due = addDays(today, offset);
      title = title.replace(re, " ");
      break;
    }
  }
  title = title.replace(/\s+(?:na|do|by|for|on)\s*$/i, "").replace(/\s{2,}/g, " ").trim();
  return { title, due, priority };
}

const BREAKDOWN: Record<Locale, string[]> = {
  cs: ["Sepsat, jak vypadá hotovo: {x}", "Rozepsat dílčí kroky: {x}", "Udělat první malý krok: {x}", "Zkontrolovat a doladit: {x}"],
  en: ["Write down what done looks like: {x}", "List the steps: {x}", "Do the first small step: {x}", "Review and polish: {x}"],
};

export function localReply(prompt: string, data: Workspace, today: DayKey, locale: Locale): AssistantReply {
  const { intent, arg } = detectIntent(prompt);
  const open = data.tasks.filter((t) => t.status !== "done");

  switch (intent) {
    case "finance": {
      const finance = data.finance ?? { positions: [], alerts: [], customTickers: [] };
      const summary = computePortfolio(finance.positions, data.quotes ?? {});
      const triggered = finance.alerts.filter((a) => a.triggeredAt !== null).length;
      const currencies = new Set(finance.positions.flatMap((p) => data.quotes?.[p.symbol]?.currency ?? []));
      const currency = currencies.size === 1 ? [...currencies][0] : pick(locale, "smíšené jednotky", "mixed units");
      const number = (n: number) => n.toLocaleString(locale === "cs" ? "cs-CZ" : "en-US", { maximumFractionDigits: 2 });
      return { content: [
        pick(locale, "**Shrnutí portfolia**", "**Portfolio summary**"),
        pick(locale, `Pozice: ${finance.positions.length}`, `Positions: ${finance.positions.length}`),
        summary.priced ? pick(locale, `Hodnota: ${number(summary.value)} ${currency} · Zisk/ztráta: ${number(summary.pnl)} ${currency}`, `Value: ${number(summary.value)} ${currency} · P&L: ${number(summary.pnl)} ${currency}`) : pick(locale, "Hodnota a zisk/ztráta: ceny nejsou dostupné.", "Value and P&L: prices unavailable."),
        pick(locale, `Oceněné pozice: ${summary.priced}/${finance.positions.length} (poslední dostupné ceny)`, `Priced positions: ${summary.priced}/${finance.positions.length} (latest available prices)`),
        pick(locale, `Aktivní alerty: ${finance.alerts.length - triggered} · Spuštěné alerty: ${triggered}`, `Active alerts: ${finance.alerts.length - triggered} · Triggered alerts: ${triggered}`),
      ].join("\n") };
    }
    case "summary": {
      const brief = dailyBrief(data, today, locale);
      if (data.focus) {
        const { sessions } = sessionsOn(data.focus, today);
        brief.points.push(pick(locale, `Dnes dokončené bloky soustředění: ${sessions}.`, `Completed focus sessions today: ${sessions}.`));
      }
      const next = suggestNext(data.tasks, today, 3);
      const lines = [brief.headline, "", ...brief.points.map((p) => `- ${p}`)];
      if (next.length > 0) {
        lines.push("", pick(locale, "**Navrhované pořadí:**", "**Suggested order:**"), ...next.map((t, i) => `${i + 1}. ${t.title}`));
      }
      return { content: lines.join("\n") };
    }
    case "week": {
      const days = reviewWindow(today);
      const from = days[0];
      const done = data.tasks.filter((t) => t.completedAt && dayKey(new Date(t.completedAt)) >= from);
      const rate = Math.round(completionRate(data.habits.filter((h) => !h.archived), days) * 100);
      const notes = data.notes.filter((n) => dayKey(new Date(n.updatedAt)) >= from).length;
      const best = data.habits.map((h) => ({ h, s: currentStreak(h, today) })).sort((a, b) => b.s - a.s)[0];
      const overdue = open.filter((t) => dueLabelKind(t.due, today) === "overdue").length;
      const lines = [
        pick(locale, "**Posledních 7 dní**", "**Last 7 days**"),
        "",
        pick(locale, `- Dokončené úkoly: **${done.length}**`, `- Tasks completed: **${done.length}**`),
        pick(locale, `- Návyky splněny na **${rate} %**`, `- Habits completed: **${rate}%**`),
        pick(locale, `- Upravené poznámky: **${notes}**`, `- Notes touched: **${notes}**`),
      ];
      if (best && best.s > 0) lines.push(pick(locale, `- Nejdelší série: **${best.h.name}** (${best.s} dní)`, `- Longest streak: **${best.h.name}** (${best.s} days)`));
      if (overdue > 0) lines.push(pick(locale, `- Po termínu zůstává: **${overdue}**`, `- Still overdue: **${overdue}**`));
      for (const g of data.goals) {
        lines.push(`- ${g.title}: **${g.current}/${g.target}** ${g.unit}`);
      }
      lines.push("", pick(locale, "Co se povedlo, co brzdilo a jaké tři věci chceš příští týden?", "What went well, what slowed you down, and which three things matter next week?"));
      return {
        content: lines.join("\n"),
        actions: [{ type: "add_note", title: pick(locale, `Týdenní přehled ${today}`, `Weekly review ${today}`), body: lines.slice(2, -2).join("\n") }],
      };
    }
    case "triage": {
      const { inbox, overdueInProjects } = triageTasks(open, today);
      const untagged = data.notes.filter((n) => n.tags.length === 0);
      if (inbox.length + untagged.length + overdueInProjects.length === 0) {
        return { content: pick(locale, "Není co třídit: žádné úkoly bez termínu, nic po termínu a všechny poznámky mají štítek.", "Nothing to triage: no undated tasks, nothing overdue and every note has a tag.") };
      }
      const due = (t: Task) => (t.due ? pick(locale, ` · po termínu od ${t.due}`, ` · overdue since ${t.due}`) : pick(locale, " · bez termínu", " · no date"));
      const lines: string[] = [];
      if (inbox.length) lines.push(pick(locale, `**Doručená pošta: bez termínu nebo po termínu (${inbox.length})**`, `**Inbox: undated or overdue (${inbox.length})**`), ...inbox.map((t) => `- ${t.title}${due(t)}`), "");
      if (overdueInProjects.length) lines.push(pick(locale, `**Po termínu v projektech (${overdueInProjects.length})**`, `**Overdue in projects (${overdueInProjects.length})**`), ...overdueInProjects.map((t) => `- ${t.title}${due(t)}`), "");
      if (untagged.length) lines.push(pick(locale, `**Poznámky bez štítku (${untagged.length})**`, `**Notes without a tag (${untagged.length})**`), ...untagged.map((n) => `- ${n.title || "—"}`), "");
      lines.push(pick(locale, "Otevři je a dej jim termín, projekt nebo štítek. Co nestojí za to, smaž.", "Open them and give each a date, project or tag. Delete what is not worth doing."));
      return { content: lines.join("\n").trim() };
    }
    case "breakdown": {
      const project = arg ? data.projects?.find((p) => matches(p.name, arg)) : undefined;
      const subject = project?.name ?? arg;
      if (!subject) {
        return { content: pick(locale, "Napiš, co mám rozložit, třeba: *rozlož projekt Stěhování*.", "Tell me what to break down, for example: *break down project Moving house*.") };
      }
      return {
        content: pick(
          locale,
          `Tady je obecná kostra pro **${subject}**. Bez napojeného modelu neznám detaily, tak schval jen kroky, které chceš přidat.`,
          `Here is a generic outline for **${subject}**. Without a connected model I do not know the details, so approve only the steps you want to add.`,
        ),
        actions: BREAKDOWN[locale].map((s) => ({ type: "add_task" as const, title: s.replace("{x}", subject), projectId: project?.id })),
      };
    }
    case "add_task": {
      const parsed = parseTaskText(arg, today);
      if (!parsed.title) return { content: pick(locale, "Jaký úkol mám přidat?", "Which task should I add?") };
      return {
        content: pick(locale, "Navrhuju přidat tento úkol:", "I suggest adding this task:"),
        actions: [{ type: "add_task", title: parsed.title, due: parsed.due, priority: parsed.priority }],
      };
    }
    case "add_note": {
      if (!arg) return { content: pick(locale, "Co si mám zapsat?", "What should I write down?") };
      const [title, ...rest] = arg.split(/\n|:\s+/);
      return { content: pick(locale, "Navrhuju uložit tuto poznámku:", "I suggest saving this note:"), actions: [{ type: "add_note", title: title.trim(), body: rest.join("\n").trim() }] };
    }
    default:
      return {
        content: pick(
          locale,
          "Tohle zatím bez napojeného modelu neumím. Na zařízení zvládnu:\n\n- **shrnutí dne** a navržené pořadí úkolů\n- **týdenní přehled** z tvých dat\n- **roztřídění** doručené pošty a poznámek bez štítku\n- **rozložení projektu** na kroky\n- **přidej úkol …** / **poznámka …**\n\nVolné otázky začnou fungovat, jakmile se v nasazení nastaví klíč k modelu.",
          "I cannot answer that without a connected model yet. On this device I can do:\n\n- a **daily summary** with a suggested task order\n- a **weekly review** from your data\n- **triage** of the inbox and untagged notes\n- **breaking a project down** into steps\n- **add task …** / **note …**\n\nFree-form questions will work once a model key is set on the deployment.",
        ),
      };
  }
}

/** Compact workspace summary sent to the model when one is configured. Never sent anywhere otherwise. */
export function buildContext(data: Workspace, today: DayKey): string {
  const open = data.tasks.filter((t) => t.status !== "done").slice(0, 60);
  const projectName = (id?: string) => data.projects?.find((p) => p.id === id)?.name;
  return JSON.stringify({
    today,
    tasks: open.map((t) => ({ title: t.title, due: t.due, priority: t.priority, project: projectName(t.projectId), status: t.status, focus: t.focus === today })),
    habits: data.habits.filter((h) => !h.archived).map((h) => ({ name: h.name, doneToday: h.log.includes(today), streak: currentStreak(h, today) })),
    goals: data.goals.map((g) => ({ title: g.title, progress: `${g.current}/${g.target} ${g.unit}`, due: g.due })),
    notes: data.notes.slice(0, 40).map((n) => ({ title: n.title, tags: n.tags })),
  });
}
