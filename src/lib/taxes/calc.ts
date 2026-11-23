import { addDays, addMonthsClamped, dayKey } from "../dates";
import type { Budget, DayKey, Invoice } from "../types";
import type { RegimeResult, TaxLine, TaxRules, TaxYear } from "./types";

const minor = (n: number) => Math.round(n * 100);
const percent = (n: number) => Math.round(n * 10) / 10;
const cz = (n: number) => Math.round(n / 100).toLocaleString("cs-CZ");
const en = (n: number) => Math.round(n / 100).toLocaleString("en-GB");

export interface IncomeRow { invoice: Invoice; amountMinor: number; czkPerUnit: number }
export interface YearIncome { totalMinor: number; rows: IncomeRow[]; unconverted: Invoice[] }

/** Invoices paid in the tax year, converted to CZK with the year's stored rates. */
export function yearIncome(invoices: Invoice[], taxYear: TaxYear): YearIncome {
  const rows: IncomeRow[] = [];
  const unconverted: Invoice[] = [];
  for (const invoice of invoices) {
    if (!invoice.paidOn || invoice.paidOn.slice(0, 4) !== taxYear.id) continue;
    if (invoice.currency === "CZK") { rows.push({ invoice, amountMinor: minor(invoice.amount), czkPerUnit: 1 }); continue; }
    const rate = taxYear.rates.find((r) => r.currency === invoice.currency);
    if (!rate) { unconverted.push(invoice); continue; }
    rows.push({ invoice, amountMinor: Math.round(minor(invoice.amount) * rate.czkPerUnit), czkPerUnit: rate.czkPerUnit });
  }
  return { totalMinor: rows.reduce((n, r) => n + r.amountMinor, 0), rows, unconverted };
}

export interface YearExpenses { totalMinor: number; rows: { date: DayKey; description: string; amountMinor: number }[]; currency: string }

/** Negative budget transactions in the categories the user marked as business expenses. */
export function yearExpenses(budget: Budget, taxYear: TaxYear): YearExpenses {
  const wanted = new Set(taxYear.expenseCategoryIds);
  const rows = wanted.size === 0 ? [] : budget.transactions
    .filter((t) => t.amount < 0 && t.categoryId && wanted.has(t.categoryId) && t.date.slice(0, 4) === taxYear.id)
    .map((t) => ({ date: t.date, description: t.description, amountMinor: -minor(t.amount) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { totalMinor: rows.reduce((n, r) => n + r.amountMinor, 0), rows, currency: budget.currency };
}

function incomeTaxLines(baseMinor: number, rules: TaxRules): TaxLine[] {
  const lower = Math.min(baseMinor, rules.incomeTax.upperThresholdMinor);
  const upper = Math.max(0, baseMinor - rules.incomeTax.upperThresholdMinor);
  const gross = Math.round(lower * rules.incomeTax.rate + upper * rules.incomeTax.upperRate);
  const base: TaxLine = {
    key: "tax.base", amountMinor: baseMinor,
    formula: { cs: `Základ daně (příjmy − výdaje)`, en: `Tax base (income − expenses)` },
    inputs: { baseMinor }, informational: true,
  };
  const rate: TaxLine = {
    key: "tax.income", amountMinor: gross,
    formula: upper > 0
      ? { cs: `15 % z ${cz(lower)} Kč + 23 % z ${cz(upper)} Kč`, en: `15% of ${en(lower)} CZK + 23% of ${en(upper)} CZK` }
      : { cs: `15 % z ${cz(baseMinor)} Kč`, en: `15% of ${en(baseMinor)} CZK` },
    inputs: { lowerMinor: lower, upperMinor: upper },
  };
  const credit: TaxLine = {
    key: "tax.credit", amountMinor: -Math.min(gross, rules.incomeTax.taxpayerCreditMinor),
    formula: { cs: `Sleva na poplatníka ${cz(rules.incomeTax.taxpayerCreditMinor)} Kč`, en: `Taxpayer credit ${en(rules.incomeTax.taxpayerCreditMinor)} CZK` },
    inputs: { creditMinor: rules.incomeTax.taxpayerCreditMinor },
  };
  return [base, rate, credit];
}

function insuranceLines(baseMinor: number, rules: TaxRules): { social: TaxLine; health: TaxLine } {
  const social = Math.round(baseMinor * rules.social.assessmentBasePercent * rules.social.ratePercent);
  const health = Math.round(baseMinor * rules.health.assessmentBasePercent * rules.health.ratePercent);
  return {
    social: {
      key: "tax.social", amountMinor: social,
      formula: { cs: `${percent(rules.social.ratePercent * 100)} % z ${percent(rules.social.assessmentBasePercent * 100)} % základu (${cz(Math.round(baseMinor * rules.social.assessmentBasePercent))} Kč)`, en: `${percent(rules.social.ratePercent * 100)}% of ${percent(rules.social.assessmentBasePercent * 100)}% of the base (${en(Math.round(baseMinor * rules.social.assessmentBasePercent))} CZK)` },
      inputs: { baseMinor },
    },
    health: {
      key: "tax.health", amountMinor: health,
      formula: { cs: `${percent(rules.health.ratePercent * 100)} % z ${percent(rules.health.assessmentBasePercent * 100)} % základu (${cz(Math.round(baseMinor * rules.health.assessmentBasePercent))} Kč)`, en: `${percent(rules.health.ratePercent * 100)}% of ${percent(rules.health.assessmentBasePercent * 100)}% of the base (${en(Math.round(baseMinor * rules.health.assessmentBasePercent))} CZK)` },
      inputs: { baseMinor },
    },
  };
}

/** Monthly advances owed for a year of standard activity (mid-year rule changes included). */
export function yearlyMinAdvances(rules: TaxRules): { socialMinor: number; healthMinor: number } {
  const social = 6 * rules.social.minMonthlyAdvanceMinor + 6 * (rules.social.julyAdvanceMinor ?? rules.social.minMonthlyAdvanceMinor);
  return { socialMinor: social, healthMinor: 12 * rules.health.minMonthlyAdvanceMinor };
}

/** Full-year main activity pays at least the statutory minimum advances, whatever the base. */
function withMinimums(lines: TaxLine[], rules: TaxRules): TaxLine[] {
  const min = yearlyMinAdvances(rules);
  return lines.map((l) => {
    const floor = l.key === "tax.social" ? min.socialMinor : l.key === "tax.health" ? min.healthMinor : undefined;
    if (floor === undefined || l.amountMinor >= floor) return l;
    return { ...l, amountMinor: floor, minimumFloor: true, formula: { cs: `${l.formula.cs} → nejméně ${cz(floor)} Kč (minimální zálohy)`, en: `${l.formula.en} → at least ${en(floor)} CZK (minimum advances)` } };
  });
}

/** Per-regime comparison of the year's tax and insurance, each line explained. */
export function compareRegimes(incomeMinor: number, expensesMinor: number, rules: TaxRules, taxYear: TaxYear): RegimeResult[] {
  const results: RegimeResult[] = [];

  // Paušální daň: 12 monthly flat advances cover tax + both insurances.
  const band = taxYear.flatTaxBand ?? rules.flatTax.bands.find((b) => incomeMinor <= b.incomeLimitMinor)?.band ?? 3;
  const flat = rules.flatTax.bands.find((b) => b.band === band)!;
  const flatEligible = incomeMinor <= rules.flatTax.bands.at(-1)!.incomeLimitMinor && incomeMinor <= flat.incomeLimitMinor;
  const flatLines: TaxLine[] = [
    { key: "tax.flat.band", amountMinor: flat.monthlyMinor * 12, formula: { cs: `${cz(flat.monthlyMinor)} Kč × 12 měsíců (pásmo ${band})`, en: `${en(flat.monthlyMinor)} CZK × 12 months (band ${band})` }, inputs: { monthlyMinor: flat.monthlyMinor } },
  ];
  results.push({
    regime: "flat_tax", eligible: flatEligible,
    blockedReason: flatEligible ? undefined : { cs: `Příjmy ${cz(incomeMinor)} Kč přesahují limit pásma ${band} (${cz(flat.incomeLimitMinor)} Kč).`, en: `Income of ${en(incomeMinor)} CZK exceeds band ${band} (${en(flat.incomeLimitMinor)} CZK).` },
    lines: flatLines, totalMinor: flat.monthlyMinor * 12,
  });

  // Běžný režim se skutečnými výdaji.
  const actualBase = Math.max(0, incomeMinor - expensesMinor);
  const actualLines = withMinimums([
    ...incomeTaxLines(actualBase, rules),
    insuranceLines(actualBase, rules).social,
    insuranceLines(actualBase, rules).health,
  ], rules);
  const actualTotal = actualLines.reduce((n, l) => n + (l.informational ? 0 : l.amountMinor), 0);
  results.push({ regime: "actual_expenses", eligible: true, lines: actualLines, totalMinor: actualTotal });

  // Paušální výdaje: fixed percent of income, capped per activity.
  const activity = taxYear.flatExpenseActivity ?? "liberal";
  const rule = rules.flatExpenses[activity];
  const flatExpenses = Math.min(Math.round(incomeMinor * rule.percent), rule.capMinor);
  const flatBase = Math.max(0, incomeMinor - flatExpenses);
  const expenseLine: TaxLine = {
    key: "tax.flatExpenses", amountMinor: flatExpenses,
    formula: { cs: `${percent(rule.percent * 100)} % z ${cz(incomeMinor)} Kč, nejvýše ${cz(rule.capMinor)} Kč`, en: `${percent(rule.percent * 100)}% of ${en(incomeMinor)} CZK, capped at ${en(rule.capMinor)} CZK` },
    inputs: { incomeMinor, capMinor: rule.capMinor }, informational: true,
  };
  const flatLinesRegime = [expenseLine, ...withMinimums([...incomeTaxLines(flatBase, rules), insuranceLines(flatBase, rules).social, insuranceLines(flatBase, rules).health], rules)];
  const flatTotal = flatLinesRegime.reduce((n, l) => n + (l.informational ? 0 : l.amountMinor), 0);
  results.push({ regime: "flat_expenses", eligible: true, lines: flatLinesRegime, totalMinor: flatTotal });

  return results;
}

export interface Obligation { filingId: string; kind: TaxRules["deadlines"][number]["kind"]; date: DayKey; labelKey: TaxRules["deadlines"][number]["label"]; filed?: DayKey; monthly?: boolean }

/** Czech public holidays for `year` as DayKeys (Easter via the anonymous Gregorian computus). */
export function czHolidays(year: number): Set<string> {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  const iso = (n: number) => new Date(Date.UTC(year, month - 1, day + n)).toISOString().slice(0, 10);
  return new Set([`${year}-01-01`, iso(-2), iso(1), `${year}-05-01`, `${year}-05-08`, `${year}-07-05`, `${year}-07-06`, `${year}-09-28`, `${year}-10-28`, `${year}-11-17`, `${year}-12-24`, `${year}-12-25`, `${year}-12-26`]);
}

const holidayCache = new Map<number, Set<string>>();

/** § 33 správního řádu: a deadline on a Saturday, Sunday or public holiday moves to the next working day. */
export function nextWorkingDay(date: DayKey): DayKey {
  let d = date;
  for (;;) {
    const year = Number(d.slice(0, 4));
    if (!holidayCache.has(year)) holidayCache.set(year, czHolidays(year));
    const dow = new Date(`${d}T12:00:00Z`).getUTCDay();
    if (dow !== 0 && dow !== 6 && !holidayCache.get(year)!.has(d)) return d;
    d = addDays(d, 1);
  }
}

/** Dated obligations for the tax year: filings (due in year+1) and monthly advances (due inside the year). */
export function obligations(rules: TaxRules, taxYear: TaxYear, today: DayKey = dayKey()): Obligation[] {
  const out: Obligation[] = [];
  const filed = new Map(taxYear.filedOn.map((f) => [f.filingId, f.date]));
  for (const d of rules.deadlines) {
    const monthlyFor = d.kind === "flat_tax" ? "flat_tax" : d.kind === "advance" ? "standard" : "none";
    const regimeOk = monthlyFor === "none" || (monthlyFor === "flat_tax" ? taxYear.regime === "flat_tax" : taxYear.regime !== "flat_tax");
    if (!regimeOk) continue;
    if (d.date === "monthly") {
      const horizon = addMonthsClamped(`${today.slice(0, 7)}-01`, 1).slice(0, 7);
      for (let m = 0; m < 12; m++) {
        const month = `${taxYear.id}-${String(m + 1).padStart(2, "0")}`;
        if (month > horizon) break;
        const last = addDays(addMonthsClamped(`${month}-01`, 1), -1);
        const date = nextWorkingDay(`${month}-${String(Math.min(d.dayOfMonth ?? 31, Number(last.slice(8)))).padStart(2, "0")}`);
        if (date > `${taxYear.id}-12-31`) continue;
        const filingId = `${d.id}:${month}`;
        out.push({ filingId, kind: d.kind, date, labelKey: d.label, filed: filed.get(filingId), monthly: true });
      }
    } else {
      const filingId = d.id;
      out.push({ filingId, kind: d.kind, date: nextWorkingDay(d.date as DayKey), labelKey: d.label, filed: filed.get(filingId) });
    }
  }
  return out.sort((a, b) => a.date.localeCompare(b.date));
}

/** Share of each payment to set aside so the year's tax and insurance are covered. */
export function reserveShare(result: RegimeResult | undefined, incomeMinor: number): { percent: number; toSetAsideMinor: number } {
  if (!result || incomeMinor <= 0) return { percent: 0, toSetAsideMinor: 0 };
  const percent = Math.min(1, result.totalMinor / incomeMinor);
  return { percent, toSetAsideMinor: Math.round(incomeMinor * percent) };
}

/** Trailing-twelve-month turnover against the VAT registration threshold. */
export function vatWatch(invoices: Invoice[], rules: TaxRules, taxYear: TaxYear, today: DayKey = dayKey()): { turnoverMinor: number; thresholdMinor: number; fraction: number } {
  const start = addMonthsClamped(today, -12);
  let turnoverMinor = 0;
  for (const invoice of invoices) {
    const paid = invoice.paidOn ?? invoice.issued;
    if (paid < start || paid > today) continue;
    if (invoice.currency === "CZK") turnoverMinor += minor(invoice.amount);
    else {
      const rate = taxYear.rates.find((r) => r.currency === invoice.currency);
      if (rate) turnoverMinor += Math.round(minor(invoice.amount) * rate.czkPerUnit);
    }
  }
  return { turnoverMinor, thresholdMinor: rules.vat.registrationThresholdMinor, fraction: rules.vat.registrationThresholdMinor ? turnoverMinor / rules.vat.registrationThresholdMinor : 0 };
}

import type { CashEvent } from "../cashflow";

/** Monthly advances as cash events for the Cashflow outlook (negative amounts). */
export function taxEvents(rules: TaxRules, taxYear: TaxYear, today: DayKey = dayKey()): CashEvent[] {
  const events: CashEvent[] = [];
  for (const d of rules.deadlines) {
    if (d.date !== "monthly") continue;
    if (d.kind === "flat_tax" && taxYear.regime !== "flat_tax") continue;
    if (d.kind === "advance" && taxYear.regime === "flat_tax") continue;
    const monthlyMinor = d.kind === "flat_tax"
      ? rules.flatTax.bands.find((b) => b.band === (taxYear.flatTaxBand ?? 1))!.monthlyMinor
      : d.id === "advance_health" ? rules.health.minMonthlyAdvanceMinor : rules.social.minMonthlyAdvanceMinor;
    for (let m = -1; m < 24; m++) {
      const first = addMonthsClamped(`${today.slice(0, 7)}-01`, m);
      const month = first.slice(0, 7);
      if (month > `${taxYear.id}-12`) break;
      if (month < `${taxYear.id}-01`) continue;
      const last = addDays(addMonthsClamped(first, 1), -1);
      const date = nextWorkingDay(`${month}-${String(Math.min(d.dayOfMonth ?? 31, Number(last.slice(8)))).padStart(2, "0")}`);
      if (date < today) continue;
      events.push({ date, amountMinor: -monthlyMinor, source: "tax", id: `tax-${d.id}-${month}` });
    }
  }
  return events;
}
