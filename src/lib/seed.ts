import { addDays, dayKey, isScheduled, lastNDays } from "./dates";
import { PALETTE } from "./accents";
import type { Invoice, Doc, Contact, AppData, Budget, DiaryEntry, Flashcard, Habit, Health, HealthDay, Learning, Locale, Mood, Settings, WorkoutKind } from "./types";

export const DEFAULT_SETTINGS: Settings = {
  theme: "system",
  look: "ink",
  accent: "blue",
  locale: "cs",
  name: "",
  weekStartsOn: 1,
  openTerminalUrl: "",
  sidebarCollapsed: false,
  tasksView: "list",
};

export const emptyBudget = (): Budget => ({ currency: "CZK", categories: [], transactions: [], subscriptions: [] });

export const emptyHealth = (): Health => ({ goals: { sleep: 8, activeMinutes: 150 }, days: [] });
export const emptyLearning = (): Learning => ({ books: [], articles: [], cards: [], yearlyBooks: 12, reviews: {} });

export function emptyData(settings: Settings = DEFAULT_SETTINGS): AppData {
  return { inbox: [], projects: [], tasks: [], notes: [], habits: [], goals: [], chat: [], budget: emptyBudget(), diary: [], health: emptyHealth(), learning: emptyLearning(), people: [], documents: [], invoices: [], jobs: [], offers: [], packages: [], cashflow: [], taxYears: [], paperwork: [], launches: [], voice: [], aiExamples: [], assets: [], timeEntries: [], timesheets: [], expenses: [], contracts: [], vehicles: [], trips: [], meetings: [], bookingRules: [], snippets: [], decisions: [], sites: [], settings };
}

const L = (locale: Locale, cs: string, en: string) => (locale === "cs" ? cs : en);

/** Optional sample workspace for exploring the modules. */
export function seedData(locale: Locale, now: Date = new Date()): AppData {
  const today = dayKey(now);
  const iso = (offsetDays: number, hour = 9) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offsetDays);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const t = (cs: string, en: string) => L(locale, cs, en);

  const projects = [
    { id: "p-os", name: "Personal OS", color: PALETTE[0], createdAt: iso(-20) },
    { id: "p-home", name: t("Domov", "Home"), color: PALETTE[1], createdAt: iso(-18) },
    { id: "p-portal", name: t("Klientský portál", "Client portal"), color: PALETTE[2], createdAt: iso(-6) },
  ];

  const inbox: AppData["inbox"] = [
    { id: "in1", text: t("Zavolat účetní kvůli daním", "Call the accountant about taxes"), source: "capture", status: "open", createdAt: iso(-1, 8), updatedAt: iso(-1, 8) },
    { id: "in2", text: t("Článek o time-blockingu", "Time-blocking article"), url: "https://example.com/time-blocking", source: "share", status: "open", createdAt: iso(0, 8), updatedAt: iso(0, 8) },
  ];

  const tasks: AppData["tasks"] = [
    { id: "t1", title: t("Projít si moduly Personal OS", "Tour the Personal OS modules"), status: "doing", priority: 3, projectId: "p-os", goalId: "g2", due: today, focus: today, createdAt: iso(-2), order: 0, subtasks: [
      { id: "t1-s1", title: t("Dnes a Úkoly", "Today and Tasks"), done: true },
      { id: "t1-s2", title: t("Poznámky a šablony", "Notes and templates"), done: false },
      { id: "t1-s3", title: t("Návyky a Finance", "Habits and Finance"), done: false },
    ] },
    { id: "t2", title: t("Nainstalovat appku na plochu (PWA)", "Install the app to the home screen (PWA)"), status: "todo", priority: 2, projectId: "p-os", goalId: "g2", due: today, focus: today, createdAt: iso(-2), order: 0 },
    { id: "t3", title: t("Napojit OpenTerminal do Financí", "Connect OpenTerminal in Finance"), status: "todo", priority: 2, projectId: "p-os", goalId: "g2", due: addDays(today, 2), createdAt: iso(-1), order: 1 },
    { id: "t4", title: t("Zaplatit pojištění", "Pay the insurance"), status: "todo", priority: 3, projectId: "p-home", due: addDays(today, -1), createdAt: iso(-5), order: 2, recurrence: "monthly" },
    { id: "t5", title: t("Objednat servis kola", "Book a bike service"), status: "todo", priority: 1, projectId: "p-home", due: addDays(today, 5), createdAt: iso(-3), order: 3 },
    { id: "t6", title: t("Sepsat nápady na týdenní review", "Write down ideas for the weekly review"), status: "todo", priority: 0, createdAt: iso(-1), order: 4 },
    { id: "t7", title: t("Návrh datového modelu portálu", "Draft the portal data model"), status: "todo", priority: 1, projectId: "p-portal", due: addDays(today, 9), createdAt: iso(-4), order: 5 },
    { id: "t8", title: t("Vybrat design a barvy", "Choose the design and colours"), status: "done", priority: 2, projectId: "p-os", createdAt: iso(-6), completedAt: iso(-1, 16), order: 0 },
    { id: "t9", title: t("Sepsat seznam modulů", "List the modules"), status: "done", priority: 1, projectId: "p-os", createdAt: iso(-7), completedAt: iso(-2, 11), order: 1 },
    { id: "t10", title: t("Uklidit pracovní stůl", "Tidy the desk"), status: "done", priority: 0, projectId: "p-home", createdAt: iso(-4), completedAt: iso(-3, 18), order: 2 },
    { id: "t11", title: t("Zálohovat fotky", "Back up photos"), status: "done", priority: 1, projectId: "p-home", createdAt: iso(-6), completedAt: iso(-4, 20), order: 3 },
    { id: "t13", title: t("Projít inbox", "Clear the inbox"), status: "done", priority: 0, createdAt: iso(-3), completedAt: iso(-1, 9), order: 5 },
    { id: "t14", title: t("Naplánovat týden", "Plan the week"), status: "done", priority: 2, createdAt: iso(-5), completedAt: iso(-1, 10), order: 6 },
    { id: "t15", title: t("Zavolat do servisu", "Call the service shop"), status: "done", priority: 1, projectId: "p-home", createdAt: iso(-6), completedAt: iso(-3, 14), order: 7 },
    { id: "t16", title: t("Objednat knihy", "Order the books"), status: "done", priority: 0, createdAt: iso(-8), completedAt: iso(-5, 12), order: 8 },
    { id: "t12", title: t("Založit repozitář", "Create the repository"), status: "done", priority: 1, projectId: "p-os", createdAt: iso(-8), completedAt: iso(0, 8), order: 4 },
  ];

  const notes: AppData["notes"] = [
    {
      id: "n1",
      title: t("Vítej v Personal OS", "Welcome to Personal OS"),
      body: t(
        "Tohle je tvůj **druhý mozek**. Všechno se ukládá přímo v tomhle zařízení a funguje i offline.\n\n## Co zkusit\n\n- [ ] Stiskni `⌘K` / `Ctrl+K` a najdi cokoliv\n- [ ] Vyber si dnešní tři priority na stránce Dnes\n- [ ] Propoj poznámky přes `[[Název poznámky]]`, třeba [[Týdenní review]]\n\n> Ukázková data smažeš v Nastavení.",
        "This is your **second brain**. Everything is stored on this device and works offline.\n\n## Things to try\n\n- [ ] Press `⌘K` / `Ctrl+K` and find anything\n- [ ] Pick today's three priorities on the Today page\n- [ ] Link notes with `[[Note title]]`, for example [[Weekly review]]\n\n> You can clear the sample data in Settings.",
      ),
      tags: ["start"],
      pinned: true,
      createdAt: iso(-3),
      updatedAt: iso(0, 8),
    },
    {
      id: "n2",
      title: t("Týdenní review", "Weekly review"),
      body: t(
        "Každou neděli večer:\n\n1. Co se povedlo?\n2. Co mě brzdilo?\n3. Tři věci na příští týden\n\nSouvisí s [[Cíle 2027]].",
        "Every Sunday evening:\n\n1. What went well?\n2. What slowed me down?\n3. Three things for next week\n\nRelated to [[Goals 2027]].",
      ),
      tags: ["review", t("rutina", "routine")],
      createdAt: iso(-10),
      updatedAt: iso(-2),
    },
    {
      id: "n3",
      title: t("Cíle 2027", "Goals 2027"),
      body: t(
        "- Zdraví: běhat 3× týdně\n- Práce: spustit [[Klientský portál – nápady]]\n- Hlava: 20 knih",
        "- Health: run three times a week\n- Work: launch [[Client portal – ideas]]\n- Mind: 20 books",
      ),
      tags: [t("cíle", "goals")],
      createdAt: iso(-12),
      updatedAt: iso(-4),
    },
    {
      id: "n4",
      title: t("Klientský portál – nápady", "Client portal – ideas"),
      body: t(
        "Další projekt po Personal OS: portál pro agentury.\n\n- AI status reporty pro klienty\n- Schvalování a připomínání\n- Sdílené jádro s Personal OS",
        "The next project after Personal OS: a portal for agencies.\n\n- AI status reports for clients\n- Approvals and reminders\n- Shared core with Personal OS",
      ),
      tags: [t("nápady", "ideas"), t("práce", "work")],
      createdAt: iso(-6),
      updatedAt: iso(-1),
    },
    {
      id: "n5",
      title: "OpenTerminal",
      body: t(
        "Open-source tržní terminál. Poběží v modulu Finance: akcie, zlato, stříbro, DXY, BTC, ETH a indikátory.",
        "Open-source market terminal. It will power the Finance module: stocks, gold, silver, DXY, BTC, ETH and indicators.",
      ),
      url: "https://github.com/ErTasselli/OpenTerminal",
      tags: ["finance", t("záložka", "bookmark")],
      createdAt: iso(-1),
      updatedAt: iso(-1),
    },
  ];

  const HISTORY = 105;
  // Deterministic history: a day is missed every `missEvery` days, counted back from yesterday, so streaks are stable.
  const mkHabit = (i: number, name: string, emoji: string, days: number[], missEvery: number, offset = 0): Habit => {
    const habit: Habit = { id: `h${i}`, name, emoji, color: PALETTE[(i + 2) % PALETTE.length], days, log: [], createdAt: iso(-HISTORY) };
    habit.log = lastNDays(HISTORY, addDays(today, -1)).filter((d, idx) => isScheduled(habit, d) && (HISTORY - 1 - idx + offset) % missEvery !== missEvery - 1);
    return habit;
  };
  const everyDay = [0, 1, 2, 3, 4, 5, 6];
  const habits = [
    mkHabit(1, t("Ranní pohyb", "Morning movement"), "🏃", everyDay, 12),
    { ...mkHabit(2, t("Číst 20 minut", "Read 20 minutes"), "📚", everyDay, 5, 1), goalId: "g1" },
    mkHabit(3, t("Meditace", "Meditation"), "🧘", [1, 2, 3, 4, 5], 8),
    mkHabit(4, t("Bez telefonu po 22:00", "No phone after 10pm"), "🌙", everyDay, 3),
  ];

  const goals: AppData["goals"] = [
    {
      id: "g1",
      title: t("Přečíst 20 knih", "Read 20 books"),
      why: t("Víc hlubokého čtení, méně scrollování.", "More deep reading, less scrolling."),
      target: 20,
      current: 7,
      unit: t("knih", "books"),
      due: `${now.getFullYear() + 1}-12-31`,
      color: PALETTE[3],
      milestones: [
        { id: "m1", title: t("Sestavit seznam", "Build the reading list"), done: true },
        { id: "m2", title: t("Prvních 10 knih", "First 10 books"), done: false },
      ],
      createdAt: iso(-40),
    },
    {
      id: "g2",
      title: t("Spustit Personal OS", "Launch Personal OS"),
      why: t("Jedno místo pro úkoly, poznámky, návyky i finance.", "One place for tasks, notes, habits and finance."),
      target: 6,
      current: 2,
      unit: t("modulů", "modules"),
      color: PALETTE[0],
      milestones: [
        { id: "m3", title: t("Design a architektura", "Design and architecture"), done: true },
        { id: "m4", title: t("Základ PWA", "PWA foundation"), done: true },
        { id: "m5", title: t("Finance s OpenTerminalem", "Finance with OpenTerminal"), done: false },
        { id: "m6", title: t("Synchronizace mezi zařízeními", "Sync across devices"), done: false },
      ],
      createdAt: iso(-20),
    },
  ];

  const category = (id: string, cs: string, en: string, color: string, limit?: number, income?: boolean) => ({ id, name: t(cs, en), color, ...(limit ? { limit } : {}), ...(income ? { income } : {}) });
  const month = today.slice(0, 8);
  const day = (n: number) => `${month}${String(Math.min(n, Number(today.slice(8, 10)))).padStart(2, "0")}`;
  const spend = (id: string, n: number, amount: number, description: string, categoryId: string) => ({ id, date: day(n), amount, description, categoryId, createdAt: iso(0) });
  const budget: Budget = {
    currency: locale === "cs" ? "CZK" : "EUR",
    categories: [
      category("c-food", "Jídlo", "Groceries", PALETTE[2], locale === "cs" ? 6000 : 400),
      category("c-home", "Bydlení", "Housing", PALETTE[0], locale === "cs" ? 15000 : 1000),
      category("c-move", "Doprava", "Transport", PALETTE[4], locale === "cs" ? 1500 : 90),
      category("c-fun", "Zábava", "Fun", PALETTE[5], locale === "cs" ? 2500 : 150),
      category("c-pay", "Výplata", "Salary", PALETTE[3], undefined, true),
    ],
    transactions: locale === "cs"
      ? [spend("t-1", 1, 42000, "Výplata", "c-pay"), spend("t-2", 1, -15000, "Nájem", "c-home"), spend("t-3", 2, -1240, "Albert", "c-food"), spend("t-4", 3, -550, "Lítačka", "c-move"), spend("t-5", 4, -890, "Kino", "c-fun"), spend("t-6", 5, -2310, "Kaufland", "c-food")]
      : [spend("t-1", 1, 3200, "Salary", "c-pay"), spend("t-2", 1, -1000, "Rent", "c-home"), spend("t-3", 2, -86, "Supermarket", "c-food"), spend("t-4", 3, -40, "Transit pass", "c-move"), spend("t-5", 4, -32, "Cinema", "c-fun"), spend("t-6", 5, -120, "Supermarket", "c-food")],
    subscriptions: [
      { id: "s-1", name: "Spotify", amount: locale === "cs" ? 199 : 10.99, currency: locale === "cs" ? "CZK" : "EUR", cycle: "monthly", next: addDays(today, 2), categoryId: "c-fun", createdAt: iso(0) },
      { id: "s-2", name: "iCloud+", amount: 0.99, currency: "USD", cycle: "monthly", next: addDays(today, 12), createdAt: iso(0) },
      { id: "s-3", name: t("Doména", "Domain"), amount: locale === "cs" ? 350 : 14, currency: locale === "cs" ? "CZK" : "EUR", cycle: "yearly", next: addDays(today, 140), createdAt: iso(0) },
    ],
  };
  const page = (n: number, mood: Mood, cs: string, en: string): DiaryEntry => ({ id: `d-${n}`, date: addDays(today, -n), mood, text: t(cs, en), createdAt: iso(n), updatedAt: iso(n) });
  const diary = [
    page(4, 5, "Výlet s přáteli, skvělý den.", "Day trip with friends, a great day."),
    page(2, 3, "Hodně schůzek, málo soustředěné práce.", "Too many meetings, not much deep work."),
    page(1, 4, "Dlouhá procházka a konečně hotový návrh rozpočtu.", "Long walk, and the budget draft is finally done."),
  ];
  const sleeps = [7.5, 6.25, 7, 8, 6.75, 7.25, 8.5, 7, 6.5, 7.75, 8, 7.25, 6, 7.5];
  const moves: Partial<Record<number, [WorkoutKind, number]>> = { 13: ["run", 35], 11: ["strength", 45], 9: ["walk", 50], 8: ["run", 30], 6: ["yoga", 25], 4: ["ride", 60], 3: ["strength", 40], 1: ["run", 40] };
  const healthDays: HealthDay[] = sleeps.map((sleep, i) => {
    const n = sleeps.length - 1 - i;
    const move = moves[n];
    return {
      date: addDays(today, -n),
      sleep,
      ...(n % 2 === 0 ? { weight: Math.round((78.4 - (13 - n) * 0.12) * 10) / 10 } : {}),
      workouts: move ? [{ id: `w-${n}`, kind: move[0], minutes: move[1] }] : [],
      updatedAt: iso(n),
    };
  });
  const health: Health = { goals: { sleep: 8, activeMinutes: 150, weight: 76 }, days: healthDays };
  const card = (n: number, deck: string, front: string, back: string, due: number, interval: number, reps: number): Flashcard => ({ id: `fc-${n}`, deck, front, back, due: addDays(today, due), interval, ease: 2.5, reps, lapses: 0, createdAt: iso(20) });
  const spanish = t("Španělština", "Spanish");
  const money = t("Finance", "Finance");
  const learning: Learning = {
    yearlyBooks: 12,
    books: [
      { id: "b-1", title: "Atomic Habits", author: "James Clear", status: "reading", pages: 320, page: 182, startedOn: addDays(today, -12), createdAt: iso(12), updatedAt: iso(1) },
      { id: "b-2", title: "Deep Work", author: "Cal Newport", status: "reading", pages: 296, page: 64, startedOn: addDays(today, -4), createdAt: iso(4), updatedAt: iso(2) },
      { id: "b-3", title: t("Malý princ", "The Little Prince"), author: "Antoine de Saint-Exupéry", status: "done", pages: 96, page: 96, rating: 5, startedOn: addDays(today, -40), finishedOn: addDays(today, -33), createdAt: iso(40), updatedAt: iso(33) },
      { id: "b-4", title: "The Psychology of Money", author: "Morgan Housel", status: "done", pages: 256, page: 256, rating: 4, startedOn: addDays(today, -70), finishedOn: addDays(today, -52), createdAt: iso(70), updatedAt: iso(52) },
      { id: "b-5", title: "Thinking, Fast and Slow", author: "Daniel Kahneman", status: "want", pages: 499, page: 0, createdAt: iso(8), updatedAt: iso(8) },
      { id: "b-6", title: "Range", author: "David Epstein", status: "want", page: 0, createdAt: iso(3), updatedAt: iso(3) },
    ],
    articles: [
      { id: "a-1", url: "https://paulgraham.com/greatwork.html", title: "How to Do Great Work", createdAt: iso(2) },
      { id: "a-2", url: "https://nextjs.org/blog", title: "Next.js blog", createdAt: iso(1) },
      { id: "a-3", url: "https://www.cnb.cz/en/monetary-policy/", title: t("ČNB – měnová politika", "CNB monetary policy"), readOn: addDays(today, -1), createdAt: iso(5) },
    ],
    cards: [
      card(1, spanish, t("děkuji", "thank you"), "gracias", 0, 1, 1),
      card(2, spanish, t("zítra", "tomorrow"), "mañana", 0, 4, 2),
      card(3, spanish, t("knihovna", "library"), "la biblioteca", 0, 0, 0),
      card(4, spanish, t("dobré ráno", "good morning"), "buenos días", 6, 10, 3),
      card(5, money, "P/E", t("Cena akcie dělená ziskem na akcii", "Share price divided by earnings per share"), 0, 3, 2),
      card(6, money, t("Pravidlo 4 %", "4% rule"), t("Roční výběr 4 % portfolia vydrží zhruba 30 let", "Withdrawing 4% of the portfolio a year lasts about 30 years"), 25, 30, 4),
    ],
    reviews: Object.fromEntries([1, 2, 3, 5, 6, 8, 9, 12, 13, 15].map((n, i) => [addDays(today, -n), [8, 12, 5, 9, 14, 6, 10, 4, 7, 11][i]])),
  };
  const birthday = (inDays: number, year?: number) => {
    const md = addDays(today, inDays).slice(5);
    return year ? `${year}-${md}` : md;
  };
  const person = (n: number, name: string, circle: Contact["circle"], every: number | undefined, ago: number[], extra: Partial<Contact> = {}): Contact => ({
    id: `p-${n}`,
    name,
    circle,
    ...(every ? { every } : {}),
    ...extra,
    touches: ago.map((d, i) => ({ id: `p-${n}-${i}`, on: addDays(today, -d), kind: (["call", "meet", "message", "call"] as const)[(n + i) % 4] })),
    createdAt: iso(120),
    updatedAt: iso(ago[0] ?? 120),
  });
  const people: Contact[] = [
    person(1, t("Máma", "Mum"), "family", 7, [9, 16, 23, 30, 38], { birthday: birthday(12, 1968), phone: "+420 601 234 567" }),
    person(2, t("Tomáš Novák", "Tom Novak"), "friends", 30, [41, 75], { birthday: birthday(3, 1994), notes: t("Rád lezení, ptát se na nový byt", "Into climbing, ask about the new flat") }),
    person(3, t("Eva Dvořáková", "Eva Dvorak"), "friends", 14, [4, 19, 33], { birthday: birthday(0) , email: "eva@example.com" }),
    person(4, t("Jan Svoboda", "Jan Svoboda"), "work", 90, [20, 110], { email: "jan@example.com", notes: t("Bývalý kolega, mentor", "Former colleague and mentor") }),
    person(5, t("Babička", "Grandma"), "family", 14, [15, 29, 44], { birthday: birthday(48, 1941) }),
    person(6, "Lucie", "other", undefined, [60]),
  ];
  const taxYear = `${today.slice(0, 4)}-04-01` >= today ? Number(today.slice(0, 4)) : Number(today.slice(0, 4)) + 1;
  const paper = (n: number, title: string, kind: Doc["kind"], expires: string, extra: Partial<Doc> = {}): Doc => ({ id: `doc-${n}`, title, kind, expires, notice: 30, createdAt: iso(200), updatedAt: iso(200), ...extra });
  const documents: Doc[] = [
    paper(1, t("Povinné ručení", "Car insurance"), "insurance", addDays(today, 12), { every: 12, provider: "Kooperativa", number: "8102 334 571", amount: 4900, currency: "CZK" }),
    paper(2, t("Technická kontrola (STK)", "Car inspection"), "vehicle", addDays(today, 74), { every: 24, notes: t("Objednat se v servisu měsíc předem", "Book the garage a month ahead") }),
    paper(3, t("Daňové přiznání", "Tax return"), "tax", `${taxYear}-04-01`, { every: 12 }),
    paper(4, t("Cestovní pas", "Passport"), "id", addDays(today, 410), { every: 120, notice: 90, number: "45 123 987" }),
    paper(5, t("Smlouva s posilovnou", "Gym membership"), "contract", addDays(today, -3), { every: 12, notice: 14, provider: "Form Factory", amount: 9600, currency: "CZK" }),
    paper(6, t("Pojištění domácnosti", "Home insurance"), "insurance", addDays(today, 160), { every: 12, provider: "Allianz", amount: 2300, currency: "CZK" }),
  ];
  const bill = (n: number, client: string, issuedAgo: number, amount: number, paidAgo?: number, description?: string): Invoice => {
    const issued = addDays(today, -issuedAgo);
    return { id: `inv-${n}`, number: `${issued.slice(0, 4)}${String(n).padStart(3, "0")}`, client, issued, due: addDays(issued, 14), amount, currency: "CZK", ...(paidAgo !== undefined ? { paidOn: addDays(today, -paidAgo) } : {}), ...(description ? { description } : {}), createdAt: iso(issuedAgo), updatedAt: iso(paidAgo ?? issuedAgo) };
  };
  const invoices: Invoice[] = [
    bill(1, "Studio Nova s.r.o.", 150, 42000, 138, t("Redesign webu", "Website redesign")),
    bill(2, "Pekárna U Mostu", 120, 12500, 104, t("Správa e-shopu", "Shop maintenance")),
    bill(3, "Studio Nova s.r.o.", 90, 38000, 80, t("Vývoj aplikace – fáze 1", "App development, phase 1")),
    bill(4, "Kavárna Lípa", 62, 8900, 50),
    bill(5, "Studio Nova s.r.o.", 30, 45000, 18, t("Vývoj aplikace – fáze 2", "App development, phase 2")),
    bill(6, "Pekárna U Mostu", 21, 12500, undefined, t("Správa e-shopu", "Shop maintenance")),
    bill(7, "Fitko Praha", 6, 16000),
  ].map((inv, i, all) => ({ ...inv, number: `${inv.issued.slice(0, 4)}${String(all.slice(0, i + 1).filter((x) => x.issued.slice(0, 4) === inv.issued.slice(0, 4)).length).padStart(3, "0")}` }));
  const jobs: AppData["jobs"] = [{
    id: "job-demo", title: t("Web pro Studio Nova", "Studio Nova website"), client: "Studio Nova s.r.o.", currency: "CZK", status: "active",
    baselinePriceMinor: 6_000_000, baselineMinutes: 3000, baselineCostRateMinor: 65_000, baselineDirectCostMinor: 370_000, baselineScope: t("Prezentační web, 5 stránek, 2 kola revizí. Texty a fotografie dodá klient.", "Five-page website, two revision rounds. Client supplies copy and photography."), baselineDue: addDays(today, 14),
    costRateMinor: 65000, directCostMinor: 370000, remainingMinutes: 1200, estimateUpdatedAt: iso(0),
    work: [{ id: "job-work-demo-1", date: addDays(today, -3), minutes: 840, note: t("Návrh rozhraní", "Interface design"), costRateMinor: 65000 }, { id: "job-work-demo-2", date: addDays(today, -2), minutes: 840, note: t("Vývoj", "Development"), costRateMinor: 65000 }, { id: "job-work-demo-3", date: addDays(today, -1), minutes: 840, note: t("Obsah a testování", "Content and testing"), costRateMinor: 65000 }],
    changes: [{ id: "job-change-demo", title: t("Druhá jazyková verze", "Second language version"), priceMinor: 800000, minutes: 480, delayDays: 3, status: "proposed" }], createdAt: iso(20), updatedAt: iso(0),
  }];
  const offers: AppData["offers"] = [{
    id: "offer-demo", title: t("E-shop pro Pekárnu U Mostu", "Pekárna U Mostu online shop"), client: "Pekárna U Mostu", currency: "CZK", status: "open",
    inquiry: t("Chtěli bychom jednoduchý e-shop na objednávky dortů s vyzvednutím na prodejně. Rozpočet zhruba do 50 000 Kč, spuštění před Vánoci.", "We would like a simple shop for cake orders with in-store pickup. Budget roughly up to CZK 50,000, launch before Christmas."),
    source: t("E-mail", "Email"), receivedOn: addDays(today, -2), scope: t("E-shop se 3 kategoriemi, platba kartou, vyzvednutí na prodejně, 1 kolo revizí.", "Shop with 3 categories, card payment, in-store pickup, one revision round."),
    work: [{ id: "offer-work-demo-1", title: t("Návrh a nastavení e-shopu", "Shop design and setup"), minutes: 1200, rateMinor: 120000 }, { id: "offer-work-demo-2", title: t("Platby a doprava", "Payments and pickup"), minutes: 600, rateMinor: 120000 }],
    expenses: [{ id: "offer-expense-demo", title: t("Šablona a licence na rok", "Theme and yearly licence"), costMinor: 350000, priceMinor: 450000 }],
    contingencyPercent: 15, discountPercent: 0, costRateMinor: 65000, validUntil: addDays(today, 12), deliveryDays: 21, createdAt: iso(-2), updatedAt: iso(0),
  }];
  const assets: AppData["assets"] = [
    {
      id: "asset-mac", name: t("MacBook Pro 14\"", "MacBook Pro 14\""), category: "computer", purchasedOn: addDays(today, -200), priceMinor: 6_500_000, currency: "CZK",
      supplier: "Apple", serial: "C02X1234ABCD", warrantyUntil: addDays(today, 165), docIds: [],
      depreciation: { method: "straight", group: 1, startYear: Number(addDays(today, -200).slice(0, 4)) },
      jobShares: [{ jobId: "job-demo", percent: 80 }], createdAt: iso(-200), updatedAt: iso(-200),
    },
    {
      id: "asset-camera", name: t("Sony A7 IV + objektivy", "Sony A7 IV + lenses"), category: "camera", purchasedOn: addDays(today, -200), priceMinor: 8_900_000, currency: "CZK",
      supplier: "Megapixel", warrantyUntil: addDays(today, -30), insurance: { provider: "Pojišťovna VZP", policy: "89012345", until: addDays(today, 6) }, docIds: [],
      financing: { type: "lease", instalmentMinor: 390_000, every: "monthly", firstOn: addDays(today, -150), count: 24, residualMinor: 900_000 },
      depreciation: { method: "accelerated", group: 1, startYear: Number(addDays(today, -200).slice(0, 4)) },
      jobShares: [{ jobId: "job-demo", percent: 20 }], createdAt: iso(-200), updatedAt: iso(-200),
    },
    {
      id: "asset-desk", name: t("Stůl a židle do studia", "Studio desk and chair"), category: "furniture", purchasedOn: addDays(today, -90), priceMinor: 2_400_000, currency: "CZK",
      supplier: "IKEA", warrantyUntil: addDays(today, 3500), docIds: [], jobShares: [], createdAt: iso(-90), updatedAt: iso(-90),
    },
  ];
  const timeEntries: AppData["timeEntries"] = [
    { id: "time-demo-1", jobId: "job-demo", clientId: "Studio Nova s.r.o.", date: addDays(today, -8), startedAt: iso(-8, 9), minutes: 180, billable: true, rateMinorPerHour: 120_000, currency: "CZK", note: t("Domovská stránka – první návrh", "Homepage first draft"), lockedBy: "timesheet-demo", createdAt: iso(-8, 9), updatedAt: iso(-8, 12) },
    { id: "time-demo-2", jobId: "job-demo", clientId: "Studio Nova s.r.o.", date: addDays(today, -7), startedAt: iso(-7, 9), minutes: 240, billable: true, rateMinorPerHour: 120_000, currency: "CZK", note: t("Galerie a kontaktní formulář", "Gallery and contact form"), lockedBy: "timesheet-demo", createdAt: iso(-7, 9), updatedAt: iso(-7, 13) },
    { id: "time-demo-3", jobId: "job-demo", clientId: "Studio Nova s.r.o.", date: addDays(today, -3), startedAt: iso(-3, 14), minutes: 90, billable: true, rateMinorPerHour: 120_000, currency: "CZK", note: t("Revize podle připomínek klienta", "Client feedback revisions"), createdAt: iso(-3, 14), updatedAt: iso(-3, 15) },
    { id: "time-demo-4", jobId: "job-demo", clientId: "Studio Nova s.r.o.", date: addDays(today, -1), startedAt: iso(-1, 9), minutes: 150, billable: true, rateMinorPerHour: 120_000, currency: "CZK", note: t("Nasazení na staging", "Staging deploy"), createdAt: iso(-1, 9), updatedAt: iso(-1, 11) },
    { id: "time-demo-5", jobId: "job-demo", clientId: "Studio Nova s.r.o.", date: today, startedAt: iso(0, 9), minutes: 60, billable: true, rateMinorPerHour: 120_000, currency: "CZK", note: t("Drobné úpravy textů", "Copy tweaks"), createdAt: iso(0, 9), updatedAt: iso(0, 10) },
    { id: "time-demo-6", date: today, startedAt: iso(0, 13), minutes: 45, billable: false, note: t("Vlastní administrativa", "Own admin"), createdAt: iso(0, 13), updatedAt: iso(0, 13) },
  ];
  const timesheets: AppData["timesheets"] = [
    { id: "timesheet-demo", clientId: "Studio Nova s.r.o.", month: today.slice(0, 7), entryIds: ["time-demo-1", "time-demo-2"], status: "sent", createdAt: iso(-6), updatedAt: iso(-5) },
  ];
  const expenses: AppData["expenses"] = [
    { id: "exp-demo-1", date: addDays(today, -2), vendor: "Adobe", totalMinor: 64_900, currency: "CZK", vatMinor: 11_265, category: "software", paidBy: "card", deductible: true, note: t("Creative Cloud – měsíční plán", "Creative Cloud monthly plan"), createdAt: iso(-2), updatedAt: iso(-2) },
    { id: "exp-demo-2", date: addDays(today, -5), vendor: "Vodafone", totalMinor: 74_900, currency: "CZK", vatMinor: 12_991, category: "phone", paidBy: "business", deductible: true, note: t("Tarif pro firmu", "Business plan"), createdAt: iso(-5), updatedAt: iso(-5) },
    { id: "exp-demo-3", date: addDays(today, -9), vendor: "IKEA", totalMinor: 240_000, currency: "CZK", category: "equipment", paidBy: "card", deductible: true, jobId: "job-demo", note: t("Police do studia", "Studio shelves"), createdAt: iso(-9), updatedAt: iso(-9) },
    { id: "exp-demo-4", date: addDays(today, -12), vendor: "RegioJet", totalMinor: 52_800, currency: "CZK", category: "travel", paidBy: "personal", deductible: true, jobId: "job-demo", note: t("Jízdenka za klientem", "Train to the client"), createdAt: iso(-12), updatedAt: iso(-12) },
    { id: "exp-demo-5", date: addDays(today, -16), vendor: t("Papírnictví Brno", "Stationery Brno"), totalMinor: 43_500, currency: "CZK", vatMinor: 7_545, category: "office", paidBy: "cash", deductible: false, createdAt: iso(-16), updatedAt: iso(-16) },
    { id: "exp-demo-6", date: addDays(today, -25), vendor: "Figma", totalMinor: 15_00, currency: "USD", category: "software", paidBy: "card", deductible: true, createdAt: iso(-25), updatedAt: iso(-25) },
    { id: "exp-demo-7", date: addDays(today, -31), vendor: t("Tiskárna Rámc", "Print shop Frame"), totalMinor: 18_900, currency: "CZK", category: "marketing", paidBy: "business", deductible: true, note: t("Vizitky", "Business cards"), createdAt: iso(-31), updatedAt: iso(-31) },
    { id: "exp-demo-8", date: addDays(today, -40), vendor: "Google", totalMinor: 29_900, currency: "CZK", category: "software", paidBy: "personal", deductible: false, createdAt: iso(-40), updatedAt: iso(-40) },
  ];
  const contracts: AppData["contracts"] = [
    { id: "ctr-demo-1", client: "Studio Nova s.r.o.", title: t("Rámcová smlouva Studio Nova", "Studio Nova framework contract"), kind: "framework", status: "active", signedOn: addDays(today, -200), startsOn: addDays(today, -180), endsOn: addDays(today, 25), autoRenew: true, noticeDays: 30, valueMinor: 45_000_00, currency: "CZK", valueKind: "monthly",
      obligations: [{ id: "obl-demo-1", title: t("Měsíční report práce", "Monthly work report"), every: "monthly" }, { id: "obl-demo-2", title: t("Předání zdrojových souborů", "Source files handover"), every: "once", dueOn: addDays(today, 12) }],
      jobIds: ["job-demo"], offerIds: [], docIds: [], createdAt: iso(-200), updatedAt: iso(-60) },
    { id: "ctr-demo-2", client: t("Kavárna Prager", "Café Prager"), title: t("Dílo – web a brand", "Work contract – web & brand"), kind: "work", status: "signed", signedOn: addDays(today, -14), startsOn: addDays(today, -10), endsOn: addDays(today, 80), valueMinor: 320_000_00, currency: "CZK", valueKind: "total",
      obligations: [{ id: "obl-demo-3", title: t("Předání návrhu", "Design handover"), every: "once", dueOn: addDays(today, 6) }],
      jobIds: [], offerIds: [], docIds: [], createdAt: iso(-14), updatedAt: iso(-14) },
    { id: "ctr-demo-3", client: t("Ing. Novák", "Mr. Novák"), title: t("NDA – spolupráce", "NDA – cooperation"), kind: "nda", status: "sent", valueMinor: undefined, obligations: [], jobIds: [], offerIds: [], docIds: [], createdAt: iso(-4), updatedAt: iso(-4) },
  ];
  const vehicles: AppData["vehicles"] = [
    { id: "veh-demo-1", name: t("Octavia 1.6", "Octavia 1.6"), plate: "3SB 4567", fuel: "petrol" },
    { id: "veh-demo-2", name: t("Transit dodávka", "Transit van"), plate: "4BR 9012", fuel: "diesel" },
  ];
  const drive = (n: number, vehicleId: string, ago: number, from: string, to: string, km: number, purpose: AppData["trips"][number]["purpose"], extra: Partial<AppData["trips"][number]> = {}): AppData["trips"][number] => ({ id: `trip-demo-${n}`, vehicleId, date: addDays(today, -ago), from, to, km, purpose, createdAt: iso(-ago, 8), updatedAt: iso(-ago, 8), ...extra });
  const trips: AppData["trips"] = [
    drive(1, "veh-demo-1", 1, "Brno", "Praha – Studio Nova", 205, "business", { jobId: "job-demo", odometerStart: 84_120, odometerEnd: 84_325, note: t("Schůzka ke kontraktu", "Contract meeting") }),
    drive(2, "veh-demo-1", 2, "Praha – Studio Nova", "Brno", 205, "business", { jobId: "job-demo", odometerStart: 84_325, odometerEnd: 84_530 }),
    drive(3, "veh-demo-1", 5, "Brno", "Babička – Hodonín", 88, "private"),
    drive(4, "veh-demo-1", 6, "Brno", "Kavárna Prager – schůzka", 14, "business", { note: t("Podpis smlouvy o dílo", "Signing the work contract") }),
    drive(5, "veh-demo-1", 9, "Brno", "Studio – dojíždění", 12, "commute"),
    drive(6, "veh-demo-1", 10, "Brno", "Pekárna U Mostu", 27, "business", { note: t("Poptávka e-shopu", "Shop inquiry") }),
    drive(7, "veh-demo-1", 16, "Brno", "Vídeň – letiště", 152, "private"),
    drive(8, "veh-demo-2", 20, "Brno", "Sklad IKEA – montážní materiál", 34, "business", { jobId: "job-demo", odometerStart: 121_400, odometerEnd: 121_434 }),
    drive(9, "veh-demo-2", 33, "Brno", "Olomouc – montáž", 78, "business", { odometerStart: 121_050, odometerEnd: 121_128 }),
    drive(10, "veh-demo-1", 34, "Brno", "Praha – Studio Nova", 205, "business", { jobId: "job-demo", odometerStart: 83_550, odometerEnd: 83_755 }),
    drive(11, "veh-demo-1", 41, "Brno", "Studio – dojíždění", 12, "commute"),
    drive(12, "veh-demo-1", 48, "Brno", "Pekárna U Mostu", 27, "business"),
  ];
  const meetings: AppData["meetings"] = [
    { id: "meet-demo-1", title: t("Hovor – Studio Nova", "Call – Studio Nova"), clientId: "p-4", jobId: "job-demo", startsAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 10, 0).toISOString(), minutes: 30, kind: "call", status: "confirmed", agenda: t("Aktualizace briefu a milníky", "Brief update and milestones"), source: "manual", createdAt: iso(-3), updatedAt: iso(-3) },
    { id: "meet-demo-2", title: t("Konzultace e-shopu – Kavárna Prager", "Shop consultation – Café Prager"), startsAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3, 14, 0).toISOString(), minutes: 60, kind: "consultation", status: "booked", source: "booking", createdAt: iso(-1), updatedAt: iso(-1) },
    { id: "meet-demo-3", title: t("Podívaná po webu – Ing. Novák", "Site review – Mr. Novák"), startsAt: new Date(now.getFullYear(), now.getMonth(), now.getDate() - 4, 15, 0).toISOString(), minutes: 45, kind: "onsite", status: "done", source: "manual", createdAt: iso(-10), updatedAt: iso(-4) },
  ];
  type SeedSnippet = AppData["snippets"][number];
  const snippet = (id: string, title: string, kind: SeedSnippet["kind"], body: string, tags: string[], extra: Partial<SeedSnippet> = {}): SeedSnippet => ({ id, title, kind, body, tags, pinned: false, uses: 0, createdAt: iso(-20), updatedAt: iso(-20), ...extra });
  const snippets: AppData["snippets"] = [
    snippet("sn-branch", t("Nová větev z main", "New branch from main"), "command", "git switch main && git pull && git switch -c {{branch}}", ["git"], { pinned: true, uses: 9, lastUsedAt: iso(-1) }),
    snippet("sn-docker", t("Vyčistit Docker", "Clean up Docker"), "command", "docker system prune -af --volumes", ["docker"], { uses: 3, lastUsedAt: iso(-6) }),
    snippet("sn-debounce", "useDebounced", "code", "export function useDebounced<T>(value: T, ms = {{ms=300}}) {\n  const [v, setV] = useState(value);\n  useEffect(() => {\n    const id = setTimeout(() => setV(value), ms);\n    return () => clearTimeout(id);\n  }, [value, ms]);\n  return v;\n}", ["react", "ts"], { language: "ts" }),
    snippet("sn-meeting", t("Shrnutí schůzky", "Meeting summary"), "prompt", t("Shrň tuto schůzku do 5 bodů, pak vypiš rozhodnutí a úkoly s vlastníkem:\n\n{{poznámky}}", "Summarize this meeting in 5 bullets, then list decisions and action items with owners:\n\n{{notes}}"), ["ai", "work"], { uses: 5, lastUsedAt: iso(-3) }),
  ];
  const probe = (seed: number, base: number, downAt: number[] = []) => Array.from({ length: 288 }, (_, i) => {
    const minutesAgo = (288 - i) * 30;
    const down = downAt.some((d) => i >= d && i < d + 3);
    const ms = Math.round(base + ((i * 37 + seed * 11) % 23) * 9 + (i % 48 === 20 ? 600 : 0));
    return { at: new Date(now.getTime() - minutesAgo * 60_000).toISOString(), ok: !down, status: down ? 503 : 200, ms: down ? 0 : ms };
  });
  const sites: AppData["sites"] = [
    { id: "site-demo-1", name: "Personal OS", url: "https://personal-os.vercel.app/", repo: "Dawe583/personal-os", pinned: true, checks: probe(1, 140), createdAt: iso(-30), updatedAt: iso(-30) },
    { id: "site-demo-2", name: t("Web pro klienta", "Client website"), url: "https://example.com/", pinned: false, checks: probe(2, 320, [210]), createdAt: iso(-30), updatedAt: iso(-30) },
  ];
  const bookingRules: AppData["bookingRules"] = [
    { id: "rule-demo-1", slug: "konzultace", kind: "consultation", minutes: 60, weekdays: [{ dow: 1, from: "09:00", to: "12:00" }, { dow: 3, from: "13:00", to: "17:00" }], bufferMinutes: 15, horizonDays: 30, blackoutDays: [], active: true },
    { id: "rule-demo-2", slug: "hovor", kind: "call", minutes: 30, weekdays: [{ dow: 2, from: "09:00", to: "16:00" }, { dow: 4, from: "09:00", to: "16:00" }], bufferMinutes: 0, horizonDays: 14, blackoutDays: [], active: true },
  ];
  return { inbox, projects, tasks, notes, habits, goals, chat: [], budget, diary, health, learning, people, documents, invoices, jobs, offers, packages: [], cashflow: [], taxYears: [], paperwork: [], launches: [], voice: [], aiExamples: [], assets, timeEntries, timesheets, expenses, contracts, vehicles, trips, meetings, bookingRules, snippets, decisions: [], sites, settings: { ...DEFAULT_SETTINGS, locale } };
}
