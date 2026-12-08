"use client";

import { useContext, useImperativeHandle, useMemo, useRef, useState, type ClipboardEvent, type FormEvent, type Ref } from "react";
import { useSearchParams } from "next/navigation";
import { DateField } from "@heroui/react/date-field";
import { NumberField } from "@heroui/react/number-field";
import { Label } from "@heroui/react/label";
import { I18nProvider } from "react-aria-components/I18nProvider";
import { DateFieldStateContext } from "react-aria-components/DateField";
import { parseDate } from "@internationalized/date";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ArrowRight, ChartLineUp, Gauge, Hourglass, ShieldCheck, Wallet } from "@/components/icons";
import { ShellLink as Link } from "@/components/shell/ShellLink";
import { Page } from "@/components/shell/Page";
import { Button, Card, CardHeader, EmptyState, Stat } from "@/components/ui/primitives";
import { AXIS_TICK } from "@/components/ui/charts";
import { AppleSegments, AppleSelect, JobFrame } from "@/features/jobs/ui";
import { forecastCashflow, newCashflowPlan, validCashflowPlan } from "@/lib/cashflow";
import { cashflowLeaks, moneyInsights } from "@/lib/money-insights";
import { InsightsCard } from "@/features/insights/InsightsCard";
import { taxEvents } from "@/lib/taxes/calc";
import { assetEvents } from "@/lib/assets";
import { newTaxYear } from "@/lib/taxes";
import { ruleFor, ruleYears } from "@/lib/taxes/rules";
import { dayKey, diffDays } from "@/lib/dates";
import { useLocale } from "@/lib/i18n";
import { useStore } from "@/lib/store";
import type { CashflowPlan } from "@/lib/types";
import { CashflowSources } from "./CashflowSources";

type DateDraft = { isComplete: () => boolean };
function PlanDateInput({ inputRef }: { inputRef: Ref<DateDraft> }) {
  const state = useContext(DateFieldStateContext);
  // React Aria retains the last complete value while individual segments are
  // placeholders, so a nullable onChange value alone cannot validate this draft.
  useImperativeHandle(inputRef, () => ({ isComplete: () => !!state && !state.segments.some((s) => s.isEditable && s.isPlaceholder) }), [state]);
  return <DateField.Input>{(segment) => <DateField.Segment segment={segment} />}</DateField.Input>;
}

function PlanForm({ plan, cs }: { plan: CashflowPlan; cs: boolean }) {
  const [error, setError] = useState(false);
  const [pasteError, setPasteError] = useState(false);
  const [balance, setBalance] = useState(plan.balanceMinor / 100);
  const [reserve, setReserve] = useState(plan.reserveMinor / 100);
  const [asOf, setAsOf] = useState<ReturnType<typeof parseDate> | null>(() => parseDate(plan.asOf));
  const dateDraft = useRef<DateDraft>(null);
  const pasteAmount = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text").trim();
    const pattern = cs ? /^-?(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:,\d{1,2})?$/ : /^-?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/;
    if (!pattern.test(text)) { event.preventDefault(); event.stopPropagation(); setPasteError(true); }
    else setPasteError(false);
  };
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (pasteError || !asOf || !dateDraft.current?.isComplete()) { setError(true); return; }
    const next = { ...plan, balanceMinor: Math.round(balance * 100), reserveMinor: Math.round(reserve * 100), asOf: asOf.toString(), updatedAt: new Date().toISOString() };
    if (!validCashflowPlan(next)) { setError(true); return; }
    useStore.getState().saveCashflowPlan(next);
    setError(false);
  };
  return <I18nProvider locale={cs ? "cs-CZ" : "en-GB"}><form onSubmit={submit} className="grid items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]">
    <NumberField value={balance} onChange={(value) => { setBalance(value); setPasteError(false); }} minValue={-1e11} maxValue={1e11} step={0.01} formatOptions={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} isRequired><Label>{cs ? `Dostupný zůstatek (${plan.currency})` : `Available balance (${plan.currency})`}</Label><NumberField.Group><NumberField.Input onPasteCapture={pasteAmount} /></NumberField.Group></NumberField>
    <NumberField value={reserve} onChange={(value) => { setReserve(value); setPasteError(false); }} minValue={0} maxValue={1e11} step={0.01} formatOptions={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} isRequired><Label>{cs ? `Minimální rezerva (${plan.currency})` : `Minimum reserve (${plan.currency})`}</Label><NumberField.Group><NumberField.Input onPasteCapture={pasteAmount} /></NumberField.Group></NumberField>
    <DateField value={asOf} onChange={setAsOf} maxValue={parseDate(dayKey())} isRequired><Label>{cs ? "Zůstatek k datu" : "Balance as of"}</Label><DateField.Group><PlanDateInput inputRef={dateDraft} /></DateField.Group></DateField>
    <Button variant="primary" type="submit">{cs ? "Uložit plán" : "Save plan"}</Button>
    {error && <p role="alert" className="text-sm text-danger">{cs ? "Zkontroluj částky a datum." : "Check amounts and date."}</p>}
    {pasteError && <p role="alert" className="text-sm text-danger">{cs ? "Použij formát 120 000,50." : "Use the format 120,000.50."}</p>}
  </form></I18nProvider>;
}

export function CashflowView() {
  const locale = useLocale();
  const cs = locale === "cs";
  const invoices = useStore((s) => s.invoices), jobs = useStore((s) => s.jobs), offers = useStore((s) => s.offers), budget = useStore((s) => s.budget), plans = useStore((s) => s.cashflow), expenses = useStore((s) => s.expenses);
  const requestedCurrency = useSearchParams().get("currency");
  const [selection, setSelection] = useState<{ request: string | null; currency: string }>();
  const currency = selection?.request === requestedCurrency ? selection.currency : requestedCurrency && /^[A-Z]{3}$/.test(requestedCurrency) ? requestedCurrency : budget.currency;
  const setCurrency = (currency: string) => setSelection({ request: requestedCurrency, currency });
  const [drafts, setDrafts] = useState<Record<string, CashflowPlan>>({});
  const [tab, setTab] = useState("outlook");
  const today = dayKey();
  const saved = plans.find((p) => p.currency === currency);
  const plan = useMemo(() => saved ?? drafts[currency] ?? newCashflowPlan(currency, today), [saved, drafts, currency, today]);
  const contracts = useStore((s) => s.contracts);
  const data = useMemo(() => ({ invoices, jobs, offers, budget, contracts }), [invoices, jobs, offers, budget, contracts]);
  const taxYears = useStore((s) => s.taxYears);
  const assets = useStore((s) => s.assets);
  const extra = useMemo(() => [
    // Tax users get advances for every year with verified rules, even before that TaxYear is saved.
    ...(currency === "CZK" && taxYears.length > 0 ? [...new Set([...taxYears.map((ty) => ty.year), ...ruleYears()])].flatMap((year) => {
      const rules = ruleFor(year);
      return rules ? taxEvents(rules, taxYears.find((ty) => ty.year === year) ?? newTaxYear(year), today) : [];
    }) : []),
    ...assetEvents(assets.filter((a) => a.currency === currency), today),
  ], [currency, taxYears, assets, today]);
  const base = useMemo(() => forecastCashflow(data, plan, false, extra), [data, plan, extra]);
  const scenario = useMemo(() => forecastCashflow(data, plan, true, extra), [data, plan, extra]);
  const result = tab === "scenarios" ? scenario : base;
  const insights = useMemo(() => [...cashflowLeaks(base, currency), ...moneyInsights({ budget, expenses }, today)], [base, currency, budget, expenses, today]);
  const money = (n: number) => new Intl.NumberFormat(cs ? "cs-CZ" : "en-GB", { style: "currency", currency, maximumFractionDigits: 0 }).format(n / 100);
  const date = (s: string) => new Intl.DateTimeFormat(cs ? "cs-CZ" : "en-GB", { day: "numeric", month: "short", year: "numeric" }).format(new Date(`${s}T12:00:00`));
  const month = (s: string) => new Intl.DateTimeFormat(cs ? "cs-CZ" : "en-GB", { month: "short", year: "2-digit" }).format(new Date(`${s}-01T12:00:00`));
  const patch = (changes: Partial<CashflowPlan>) => {
    const next = { ...plan, ...changes, updatedAt: new Date().toISOString() };
    if (saved) useStore.getState().saveCashflowPlan(next);
    else setDrafts((previous) => ({ ...previous, [currency]: next }));
  };
  const toggle = (field: "excludedJobIds" | "includedOfferIds", id: string) => patch({ [field]: plan[field].includes(id) ? plan[field].filter((i) => i !== id) : [...plan[field], id] });
  const currencies = [...new Set([budget.currency, currency, "CZK", "EUR", "USD", "GBP", ...plans.map((p) => p.currency), ...invoices.map((i) => i.currency), ...jobs.map((j) => j.currency), ...offers.map((o) => o.currency), ...budget.subscriptions.map((s) => s.currency)])].sort();
  const subscriptionCount = budget.subscriptions.filter((s) => !s.cancelled && s.currency === currency).length;
  const hasCosts = result.historyMonths > 0 || subscriptionCount > 0;
  const chart = result.months.map((row, i) => ({ ...row, base: base.months[i].balance }));
  const runway = result.zeroOn ? `${Math.max(0, diffDays(result.zeroOn, plan.asOf))} ${cs ? "dní" : "days"}` : `${cs ? "Více než" : "Beyond"} ${plan.months} ${cs ? "měsíců" : "months"}`;
  const reserveRunway = result.reserveOn ? `${Math.max(0, diffDays(result.reserveOn, plan.asOf))} ${cs ? "dní" : "days"}` : `${cs ? "Více než" : "Beyond"} ${plan.months} ${cs ? "měsíců" : "months"}`;

  return <JobFrame><Page title={cs ? "Cashflow a prognóza" : "Cashflow & forecast"} subtitle={cs ? "Peníze, které přijdou. Prostor, který ti zůstane." : "Money coming in. Room to keep going."}>
    <div className="space-y-6 pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <AppleSegments label={cs ? "Obrazovka cashflow" : "Cashflow view"} value={tab} onChange={setTab} options={[{ value: "outlook", label: cs ? "Výhled" : "Outlook" }, { value: "runway", label: "Runway" }, { value: "scenarios", label: cs ? "Scénáře" : "Scenarios" }]} />
        <div className="flex w-full items-center gap-3 sm:w-auto"><div className="w-24 shrink-0"><AppleSelect label={cs ? "Měna" : "Currency"} value={currency} onChange={setCurrency} options={currencies} hideLabel /></div><div className="min-w-0 flex-1"><AppleSegments label={cs ? "Horizont" : "Horizon"} value={String(plan.months)} onChange={(v) => patch({ months: Number(v) as 3 | 6 | 12 })} options={[3, 6, 12].map((n) => ({ value: String(n), label: `${n} ${cs ? "měs." : "mo"}` }))} /></div></div>
      </div>
      <Card><CardHeader title={cs ? "Tvůj výchozí bod" : "Your starting point"} icon={<Wallet />} />
        {!saved && <p className="mb-4 text-sm text-fg-muted">{cs ? "Začni skutečným zůstatkem. Bankovní účet nepřipojujeme; historie příjmů není hotovost." : "Start with your actual balance. No bank connection; historical income is not cash on hand."}</p>}
        <PlanForm key={`${currency}-${plan.balanceMinor}-${plan.reserveMinor}-${plan.asOf}`} plan={plan} cs={cs} />
        {plan.asOf < today && <p className="mt-3 text-xs text-fg-muted">{cs ? "Plán vychází z uloženého data. Pro aktuální výhled obnov zůstatek i datum." : "This plan uses its saved date. Refresh both balance and date for a current outlook."}</p>}
      </Card>
      <div className="compact-overview grid grid-cols-2 gap-3 xl:grid-cols-4" data-testid="cashflow-metrics">
        <Card className="p-3 sm:p-4"><Stat icon={<ChartLineUp weight="duotone" />} label={cs ? "Na konci výhledu" : "Closing balance"} value={saved ? money(result.months.at(-1)!.balance) : "—"} sub={date(result.end)} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<Hourglass weight="duotone" />} label={cs ? "Do vyčerpání hotovosti" : "Cash runway"} value={saved ? (result.zeroOn ? <span className="text-danger">{runway}</span> : runway) : "—"} sub={cs ? "Včetně očekávaných příjmů" : "Including expected income"} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<ShieldCheck weight="duotone" />} label={cs ? "Pod minimální rezervou" : "Below reserve"} value={saved ? (result.reserveOn ? <span className="text-danger">{date(result.reserveOn)}</span> : cs ? "V bezpečí" : "No breach") : "—"} sub={money(plan.reserveMinor)} wrapSub /></Card>
        <Card className="p-3 sm:p-4"><Stat icon={<Wallet weight="duotone" />} label={cs ? "Běžné výdaje / měsíc" : "Monthly baseline costs"} value={hasCosts ? money(result.monthlyBurnMinor) : "—"} sub={hasCosts ? cs ? `${base.historyMonths ? `${base.historyMonths} měs. rozpočtu · ` : ""}${subscriptionCount} předplatných` : `${base.historyMonths ? `${base.historyMonths} budget months · ` : ""}${subscriptionCount} subscriptions` : cs ? `Chybí uzavřený měsíc výdajů i předplatné v ${currency}` : `No complete expense month or subscriptions in ${currency}`} wrapSub /></Card>
      </div>
      <InsightsCard insights={insights} kinds={["leak", "subRise", "recurring"]} />
      <Card data-testid="cashflow-simulator-link"><CardHeader title={cs ? "Dlouhodobé scénáře" : "Long-term scenarios"} icon={<Gauge />} action={<Link href="/finance?tab=simulator" className="text-accent-text" aria-label={cs ? "Otevřít simulátor" : "Open simulator"}><ArrowRight aria-hidden className="size-4" /></Link>} />
        <p className="text-sm text-fg-muted">{cs ? "Projeď čistý majetek 12–60 měsíců dopředu s býčími / základními / medvědími pásmy a zátěžovými scénáři ve Finance simulátoru." : "Project net worth 12–60 months out with bull / base / bear bands and stress presets in the Finance simulator."}</p>
      </Card>
      {tab === "runway" && <Card><CardHeader title={cs ? "Jak dlouho vydrží rezerva?" : "How long will your reserve last?"} icon={<ShieldCheck />} />
        <p className="text-3xl font-semibold tracking-tight">{saved ? reserveRunway : cs ? "Nejprve ulož zůstatek" : "Save a balance first"}</p>
        <p className="mt-3 text-sm text-fg-muted">{cs ? "Do rezervy bez jakýchkoli nových příjmů:" : "Until reserve without any new income:"} {saved && result.monthlyBurnMinor > 0 ? `${Math.max(0, (plan.balanceMinor - plan.reserveMinor) / result.monthlyBurnMinor).toFixed(1)} ${cs ? "měsíců" : "months"}` : cs ? "Nelze určit bez uloženého zůstatku a historie výdajů nebo předplatného." : "Unknown without a saved balance and expense history or subscriptions."}</p>
        <p className="mt-2 text-sm text-fg-muted">{cs ? "Překročení rezervy sledujeme den po dni; běžné výdaje rozkládáme rovnoměrně. Výhled není záruka platby." : "Reserve crossings are checked daily; baseline expenses are spread evenly. Forecasts are not payment guarantees."}</p>
      </Card>}
      {tab === "scenarios" && <Card><CardHeader title={cs ? "Co když…" : "What if…"} action={<Button size="sm" onPress={() => patch({ excludedJobIds: [], includedOfferIds: [] })}>{cs ? "Obnovit základ" : "Reset scenario"}</Button>} />
        {!saved && <p className="mb-4 text-sm text-fg-muted">{cs ? "Scénář je zatím dočasný. Uloží se spolu s výchozím zůstatkem." : "Scenario changes stay temporary until you save your opening balance."}</p>}
        <p className="mb-4 text-sm text-fg-muted">{cs ? "Odeber zakázku nebo počítej s přijetím nabídky. Mění se jen scénář, nikdy původní data." : "Remove a job or assume an offer is accepted. Only this scenario changes, never the source records."}</p>
        <div className="grid gap-5 md:grid-cols-2"><div><h3 className="mb-2 text-xs font-semibold text-fg-muted">{cs ? "Bez zakázky" : "Without job"}</h3>{base.jobRows.map(({ job, remainingMinor }) => <Button key={job.id} className="mb-2 h-auto min-h-11 w-full justify-between whitespace-normal py-2 text-left" aria-pressed={plan.excludedJobIds.includes(job.id)} onPress={() => toggle("excludedJobIds", job.id)}><span>{plan.excludedJobIds.includes(job.id) ? "− " : "+ "}{job.title}</span><span className="shrink-0 text-xs">{money(remainingMinor)}</span></Button>)}</div>
          <div><h3 className="mb-2 text-xs font-semibold text-fg-muted">{cs ? "S přijatou nabídkou" : "With accepted offer"}</h3>{base.offerRows.filter(({ offer }) => offer.status !== "approved").map(({ offer }) => <Button key={offer.id} className="mb-2 h-auto min-h-11 w-full justify-start whitespace-normal py-2 text-left" aria-pressed={plan.includedOfferIds.includes(offer.id)} onPress={() => toggle("includedOfferIds", offer.id)}>{plan.includedOfferIds.includes(offer.id) ? "✓ " : "+ "}{offer.title}</Button>)}</div></div>
        {!base.jobRows.length && !base.offerRows.length && <p className="text-sm text-fg-muted">{cs ? "Přidej zakázku nebo poptávku pro porovnání scénářů." : "Add a job or inquiry to compare scenarios."}</p>}
        <p className="mt-3 text-sm font-medium" data-testid="cashflow-scenario-delta">{cs ? "Rozdíl oproti základu:" : "Difference from baseline:"} {money(scenario.months.at(-1)!.balance - base.months.at(-1)!.balance)}</p>
      </Card>}
      <Card><CardHeader title={tab === "scenarios" ? cs ? "Scénář vs. základ" : "Scenario vs baseline" : cs ? "Vývoj hotovosti" : "Cash outlook"} icon={<ChartLineUp />} />
        {!saved ? <EmptyState icon={<Wallet />} title={cs ? "Nejprve ulož výchozí zůstatek" : "Save your starting balance first"} hint={cs ? "Výhled počítáme až ze skutečné hotovosti, aby nulový plán nevypadal jako růst bez kontextu." : "The forecast starts from real cash on hand, so an unsaved zero plan cannot look like unsupported growth."} /> : <>
        <div role="img" aria-label={cs ? "Graf zůstatku; přesná čísla jsou v tabulce níže" : "Balance chart; exact values in the table below"} className="h-64 w-full min-w-0 sm:h-80">
          <ResponsiveContainer width="100%" height="100%"><ComposedChart data={chart} margin={{ left: -10, right: 10, top: 10, bottom: 0 }}><defs><linearGradient id="cashflow-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="var(--accent)" stopOpacity={0.25} /><stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} /></linearGradient></defs><CartesianGrid vertical={false} stroke="var(--hairline)" /><XAxis dataKey="month" tickFormatter={month} tick={AXIS_TICK} axisLine={false} tickLine={false} minTickGap={25} /><YAxis tickFormatter={(n: number) => `${Math.round(n / 100000)}k`} tick={AXIS_TICK} axisLine={false} tickLine={false} width={52} /><Tooltip labelFormatter={(s) => month(String(s))} formatter={(n) => money(Number(n))} contentStyle={{ background: "var(--bg-elevated)", border: "1px solid var(--hairline)", borderRadius: 14 }} /><ReferenceLine y={plan.reserveMinor} stroke="var(--danger)" strokeDasharray="4 4" /><Area type="monotone" dataKey="balance" name={cs ? "Zůstatek" : "Balance"} stroke="var(--accent)" fill="url(#cashflow-fill)" strokeWidth={2.5} isAnimationActive={false} />{tab === "scenarios" && <Line type="monotone" dataKey="base" name={cs ? "Základ" : "Baseline"} stroke="var(--fg-subtle)" strokeDasharray="5 5" dot={false} isAnimationActive={false} />}</ComposedChart></ResponsiveContainer>
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-fg-muted"><span>— {currency} · {cs ? "očekávaný zůstatek" : "expected balance"}</span><span className="text-danger">┄ {cs ? "minimální rezerva" : "minimum reserve"}</span></div>
        <div className="mt-5 overflow-x-auto rounded-lg" tabIndex={0} role="region" aria-label={cs ? "Měsíční výhled" : "Monthly outlook"}><table className="w-full min-w-[540px] text-left text-xs tabular" aria-label={cs ? "Měsíční výhled" : "Monthly outlook"}><thead className="text-fg-muted"><tr>{[cs ? "Měsíc" : "Month", cs ? "Faktury" : "Invoices", cs ? "Pipeline" : "Pipeline", cs ? "Výdaje" : "Costs", cs ? "Čistý tok" : "Net flow", cs ? "Zůstatek" : "Balance"].map((h) => <th key={h} scope="col" className="px-2 py-3 font-medium">{h}</th>)}</tr></thead><tbody>{result.months.map((row) => <tr key={row.month} className="border-t border-hairline"><th scope="row" className="px-2 py-3 font-medium">{month(row.month)}</th>{[row.invoices, row.pipeline, -row.expenses, row.net, row.balance].map((n, i) => <td key={i} className={`px-2 py-3 whitespace-nowrap ${n < 0 ? "text-danger" : "text-fg"}`}>{money(n)}</td>)}</tr>)}</tbody></table></div>
        </>}
      </Card>
      {saved && <CashflowSources months={result.months} events={result.events} cs={cs} money={money} month={month} />}
      <div className="grid gap-5 lg:grid-cols-2">
        <Card><CardHeader title={cs ? "Zaplatí pozdě?" : "Will they pay late?"} action={<Link href="/invoices" className="text-accent-text" aria-label={cs ? "Faktury" : "Invoices"}><ArrowRight aria-hidden className="size-4" /></Link>} />
          {!base.invoiceRisks.length && <p className="text-sm text-fg-muted">{cs ? "Žádné neuhrazené faktury v této měně." : "No unpaid invoices in this currency."}</p>}
          {base.invoiceRisks.map(({ invoice, probability, samples, clientSamples }) => <Link key={invoice.id} href="/invoices" className="flex items-start justify-between gap-3 border-t border-hairline py-3 first:border-0"><span className="min-w-0"><span className="block truncate text-sm font-medium">{invoice.client}</span><span className="text-xs text-fg-muted">{invoice.number} · {money(Math.round(invoice.amount * 100))}</span><span className="mt-1 block text-xs text-fg-subtle">{samples ? `${samples} ${cs ? "uhrazených faktur" : "paid invoices"} · ${clientSamples ? cs ? "tento klient" : "this client" : cs ? "celá historie" : "all clients"}` : cs ? "Bez historie · výchozí odhad" : "No history · prior estimate"}</span></span><span className="shrink-0 rounded-full bg-fill px-2.5 py-1 text-xs font-semibold">{Math.round(probability * 100)} %</span></Link>)}
        </Card>
        <Card><CardHeader title={cs ? "Šance přijetí nabídky" : "Offer acceptance likelihood"} action={<Link href="/offers" className="text-accent-text" aria-label={cs ? "Poptávky" : "Quotes"}><ArrowRight aria-hidden className="size-4" /></Link>} />
          {!base.offerRows.length && <p className="text-sm text-fg-muted">{cs ? "Žádné otevřené nabídky v této měně." : "No open offers in this currency."}</p>}
          {base.offerRows.map(({ offer, probability, samples, clientSamples }) => <Link key={offer.id} href={`/offers?offer=${encodeURIComponent(offer.id)}`} className="flex items-start justify-between gap-3 border-t border-hairline py-3 first:border-0"><span className="min-w-0"><span className="block truncate text-sm font-medium">{offer.title}</span><span className="text-xs text-fg-muted">{offer.client}</span><span className="mt-1 block text-xs text-fg-subtle">{samples ? `${samples} ${cs ? "rozhodnutí" : "decisions"} · ${clientSamples ? cs ? "tento klient" : "this client" : cs ? "celá historie" : "all clients"}` : cs ? "Bez historie · výchozí odhad" : "No history · prior estimate"}</span></span><span className="shrink-0 rounded-full bg-fill px-2.5 py-1 text-xs font-semibold">{Math.round(probability * 100)} %</span></Link>)}
        </Card>
      </div>
      <Card><CardHeader title={cs ? "Z čeho výhled počítáme" : "Forecast assumptions"} icon={<ShieldCheck />} />
        <div className="space-y-3 text-sm leading-relaxed text-fg-muted">
          <p>{cs ? "Vše se počítá na zařízení. Nejde o model AI: používáme četnosti z historie s vyhlazením dvěma výchozími pozorováními (50 % bez historie). Rozpracovaná nabídka má poloviční váhu, prošlá nebo odmítnutá žádnou; převedená se počítá jen jako zakázka." : "Computed on your device, not an AI model: local frequencies smoothed with two prior observations (50% with no history). Draft offers receive half weight, expired or declined offers none; converted offers count only as jobs."}</p>
          <p>{cs ? "Faktury dělíme na včasnou a opožděnou část podle pravděpodobnosti. Zpoždění je průměr z historie, jinak 14 dní. Po splatnosti už je pozdní platba jistá, nikoli datum úhrady. Zakázky očekáváme k termínu (jinak za 30 dní), nabídky za 14 dní + délka dodání." : "Invoices split into on-time and delayed portions by likelihood. Delay is the historical average, or 14 days. Overdue means certainly late, not certainly paid. Jobs arrive at their due date (or in 30 days), offers in 14 days + delivery time."}</p>
          <p>{cs ? "Faktury odečítáme od nejstarší aktivní zakázky stejného klienta a měny, pokud byly vydány po jejím založení; každou jen jednou. U více souběžných zakázek jde o odhad přiřazení. Schválené vícepráce jsou zahrnuté, náklady práce nejsou bankovní výdaj." : "Invoices reduce the oldest active job for the same client and currency when issued since its creation, each invoice once. With concurrent jobs this allocation is an estimate. Approved changes are included; labour costs are not bank expenses."}</p>
          {!!base.jobRows.length && <ul className="space-y-1 text-xs">{base.jobRows.map(({ job, allocatedMinor, remainingMinor }) => <li key={job.id}>{job.title}: {cs ? "vyfakturováno" : "allocated invoices"} {money(allocatedMinor)} · {cs ? "zbývá" : "remaining"} {money(remainingMinor)}</li>)}</ul>}
          <p>{cs ? `Průměr rozpočtu: ${base.historyMonths} uzavřené měsíce (nejvýše 3), ${money(base.averageMinor)} měsíčně. S roční historií přimícháme 50 % stejného měsíce loni. Příjmy z rozpočtu nepředpovídáme. Transakce propojené s předplatným vynecháváme a předplatné účtujeme v termínech.` : `Budget average: ${base.historyMonths} complete months (up to 3), ${money(base.averageMinor)} monthly. With a year of history, blend 50% of the same month last year. Budget income is not extrapolated. Linked subscription transactions are excluded; subscriptions use their billing dates.`}</p>
          {!base.historyMonths && <p className="font-medium text-fg">{cs ? "Chybí historie výdajů. Nulový odhad neznamená nulové životní náklady." : "Expense history is missing. A zero estimate does not mean zero living costs."}</p>}
          {!!base.ignoredCurrencies.length && <p>{cs ? "Bez převodu měn. V tomto výhledu nejsou:" : "No currency conversion. Excluded from this view:"} {base.ignoredCurrencies.join(", ")}.</p>}
        </div>
      </Card>
    </div>
  </Page></JobFrame>;
}
