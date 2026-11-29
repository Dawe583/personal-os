# Taxes and contributions (Daně a odvody OSVČ)

Inspired by the RFS theme *The $15-an-Hour Expert*: the app turns a self-employed person into their own well-prepared tax clerk. It prepares numbers and checklists; it never files anything and every output is a draft to check.

Scope for v1: a Czech sole trader (OSVČ) with income from invoices, choosing between the flat-rate tax regime (paušální daň), flat-rate expenses (paušální výdaje) and actual expenses. VAT payers, employees with side income, Slovak rules and partnerships are later.

## Screens

- **Year in numbers (Rok v číslech).** Income from paid invoices, expenses from selected Budget categories, and a side-by-side comparison of actual expenses, flat-rate expenses and the flat-rate tax for the year, with the cheapest highlighted and every line explained.
- **Obligations calendar (Kalendář povinností).** Tax return, the annual overviews for social insurance (ČSSZ) and the health insurer, monthly advances or flat-rate tax payments, and the VAT registration threshold watch.
- **Filing guide (Průvodce podáním).** A step-by-step checklist per filing, in plain Czech, with what to prepare, where to file and links to the official forms. Steps are ticked off and kept per year.
- **Tax reserve (Rezerva na daně).** The share of each received payment to set aside, and how much should be set aside so far this year.

## Data

```ts
// src/lib/taxes/types.ts
interface TaxYear {
  id: string;                    // "2026"
  year: number;
  regime: "flat_tax" | "flat_expenses" | "actual_expenses";
  flatExpenseActivity?: "crafts" | "trade" | "liberal" | "rental"; // picks the rule's percentage
  flatTaxBand?: 1 | 2 | 3;
  healthInsurer?: string;        // e.g. "VZP"; deadlines differ only by contact details
  expenseCategoryIds: ID[];      // Budget categories that are business expenses
  rates: { currency: string; czkPerUnit: number; source: "uniform" | "manual" }[]; // CZK conversion for foreign invoices
  steps: { filingId: string; stepId: string; doneAt: string }[];
  filedOn: { filingId: string; date: DayKey }[];
  updatedAt: string;
}
```

`AppData.taxYears: TaxYear[]` is a side domain (`personal-os:taxYears:v1`) with the next backup version. Income and expenses are not copied: they are always derived from Invoices and Budget, so editing an invoice updates the year.

### Rules are data, not code

Rates, limits and deadlines change every year and must be checked against official sources before each release, so they live in versioned rule files:

```
src/lib/taxes/rules/cz-2026.ts   // one file per tax year
src/lib/taxes/rules/index.ts     // ruleFor(year) → TaxRules | undefined
```

```ts
interface TaxRules {
  country: "CZ";
  year: number;
  verifiedOn: DayKey;                       // when someone checked the values
  sources: { label: string; url: string }[]; // Finanční správa, ČSSZ, health insurers
  incomeTax: { rate: number; upperRate: number; upperThresholdMinor: number; taxpayerCreditMinor: number };
  flatExpenses: Record<"crafts" | "trade" | "liberal" | "rental", { percent: number; capMinor: number }>;
  flatTax: { bands: { band: 1 | 2 | 3; incomeLimitMinor: number; monthlyMinor: number }[] };
  social: { assessmentBasePercent: number; ratePercent: number; minMonthlyAdvanceMinor: number };
  health: { assessmentBasePercent: number; ratePercent: number; minMonthlyAdvanceMinor: number };
  vat: { registrationThresholdMinor: number };
  deadlines: { id: string; kind: "return" | "social_overview" | "health_overview" | "advance" | "flat_tax" | "flat_tax_entry"; date: DayKey | "monthly"; dayOfMonth?: number; label: MessageKey }[];
}
```

A year without a rule file shows the year's numbers but no calculation, with a note that rules for that year are not available yet. No rate is ever guessed or carried over from another year. The values are filled in, with sources, in the first delivery slice; this plan deliberately does not quote them.

## Calculation (`src/lib/taxes/calc.ts`, pure)

- `yearIncome(invoices, taxYear)`: invoices paid in the year (`paidOn`), converted to CZK with the year's stored rate; an invoice in a currency without a rate is listed as unconverted and excluded, never assumed.
- `yearExpenses(budget, taxYear)`: negative transactions in the selected categories.
- `compareRegimes(income, expenses, rules, taxYear)`: income tax, social and health insurance for each regime, each line a `TaxLine { key, amountMinor, formula, inputs }`. The `formula` and `inputs` are what the explanation shows, so "why is this number what it is" is answered locally, without AI.
- `obligations(rules, taxYear, today)`: dated deadlines, with "filed" ticks from `filedOn`.
- `reserveShare(...)`: the expected total tax and insurance divided by expected income, applied to each payment.
- `vatWatch(invoices, rules, today)`: turnover over the trailing twelve months against the registration threshold, as a Studio overview signal when it gets close.

## AI layer

Explanations are deterministic from `TaxLine`. Optional cloud help adds a `tax_explain` mode to `/api/assistant` that receives only the aggregated lines of one comparison (amounts, formulas, regime, year), no invoices, clients or transactions, and returns a plain-language explanation. The UI labels it as a draft that is not tax advice.

## Integrations

- **Invoices** for income; **Budget** for expenses; **Assets** contributes depreciation to actual expenses once it lands.
- **Documents**: a filed return can be recorded as a `tax` document; Records uses it as proof of income.
- **Cashflow**: `taxEvents()` feeds payments and advances into the outlook.
- **Reminders**: a `tax` kind in `lib/reminders.ts` for deadlines not yet filed, with the existing notice window.
- **Studio overview**: the next deadline and the VAT watch.

## Delivery slices

1. ~~Rule format, the current year's rule file with sources, `calc.ts` with unit tests (including a year without rules and an unconverted currency), the `taxYears` domain and backup version.~~ Shipped: `rules/cz-2026.ts` and `cz-2027.ts`, `calc.ts`, `personal-os:taxYears:v1`, backup version 17.
2. ~~`/taxes` with Year in numbers and Tax reserve, Czech and English, desktop and mobile.~~ Shipped, with the obligations calendar and the filing guide alongside.
3. ~~Obligations calendar, Filing guide, reminders kind, `taxEvents` for Cashflow, Studio overview signal, optional `tax_explain`.~~ Shipped except `tax_explain`: the obligations, guide, the tax reminder kind, `taxEvents` in the Cashflow outlook and the radar item all exist; the cloud explanation mode is still open. The shipped screen also adds the Expenses module's deductible total and the logbook's mileage write-off to actual expenses, each counted once.

## Risks

- Wrong values are the main risk. Every rule file records `verifiedOn` and sources, and the UI shows them on every result.
- This is not tax advice: the module states it on every screen and never submits anything.
